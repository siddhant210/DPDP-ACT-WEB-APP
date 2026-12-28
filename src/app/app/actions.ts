'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { audit, control, withOrg } from '@/lib/db'
import { encrypt, newToken, sha256 } from '@/lib/crypto'
import { can, type Role, type Staff } from '@/lib/auth'
import { email, optional, read, staffAction, text, tick } from '@/lib/action'
import { APP_NAME, APP_URL, PLANS } from '@/lib/config'
import { parseContact } from '@/lib/contact'
import { UserError } from '@/lib/errors'
import { clientIp, rateLimit } from '@/lib/http'
import { deliver, queueMessage } from '@/lib/messages'
import { acceptAgreements, hasAccepted } from '@/lib/legal'
import { LANGUAGES, STRINGS, type StringKey } from '@/lib/i18n'
import { AUDIT_QUESTIONS, DPIA_QUESTIONS, LEGITIMATE_USES, SAFEGUARDS } from '@/lib/templates'
import { latestNotice, publishNotice } from '@/lib/domain/notice'
import { closeRequest, newRef } from '@/lib/domain/requests'
import { addressOf, assertCanAdd, contactHash, createPrincipal, erasePrincipal, GUARDIAN_METHODS, setGuardian, type GuardianMethod } from '@/lib/domain/principals'
import { recordConsent } from '@/lib/domain/consent'
import { notifyPeople } from '@/lib/domain/breach'
import { checkWebhookUrl } from '@/lib/domain/webhooks'
import { createPaymentLink } from '@/lib/payments'
import { confirmTasks, newNonce } from '@/lib/domain/vendors'
import { ASSET_KINDS, suggestedAssets } from '@/lib/datamap'

const by = (s: Staff) => ({ type: 'staff', id: s.userId }) as const
const id = z.uuid()
const date = z.union([z.literal(''), z.iso.date()]).default('').transform(v => v || null)
const list = (v: string) => [...new Set(v.split(/[\n,]/).map(x => x.trim()).filter(Boolean))]

export const acceptLatest = staffAction('own', async (s, form) => {
  const f = read({ title: text(100) }, form)
  if (!await hasAccepted(s.orgId)) await acceptAgreements(s.orgId, s.userId, s.name, f.title, await clientIp())
  redirect('/app')
})

// ── Purposes and notice ──
export const savePurpose = staffAction('manage', async (s, form) => {
  const f = read({ id: id.optional(), code: z.string().trim().regex(/^[a-z0-9_]{2,60}$/, 'use small letters, numbers and _ only'), name: text(120), description: text(1000), data_items: text(2000), legal_basis: z.enum(['consent', 'legitimate_use']), clause: z.string().default(''), tracking: tick, retention_days: z.coerce.number().int().min(1).max(36500), active: tick }, form)
  if (f.legal_basis === 'legitimate_use' && !Object.hasOwn(LEGITIMATE_USES, f.clause)) throw new UserError('Choose which part of section 7 allows this use.')
  const vendors = z.array(id).parse(form.getAll('vendors')), items = list(f.data_items)
  const row = [f.name, f.description, items, f.legal_basis, f.legal_basis === 'consent' ? null : f.clause, f.tracking, f.retention_days, vendors]
  await withOrg(s.orgId, async tx => {
    if (f.id) {
      // A changed English text makes old translations wrong, so they are cleared.
      const done = await tx.one(`UPDATE purposes SET translations = CASE WHEN name = $3 AND description = $4 AND data_items = $5 THEN translations ELSE '{}' END,
        name = $3, description = $4, data_items = $5, legal_basis = $6, legitimate_use_clause = $7, tracking_or_ads = $8, retention_days = $9, processor_ids = $10, active = $11 WHERE org_id = $1 AND id = $2 RETURNING code`, [s.orgId, f.id, ...row, f.active])
      if (!done) throw new UserError('Purpose not found.')
    } else if (!await tx.one(`INSERT INTO purposes (org_id, code, name, description, data_items, legal_basis, legitimate_use_clause, tracking_or_ads, retention_days, processor_ids) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`, [s.orgId, f.code, ...row]))
      throw new UserError('That code is already used.')
    await audit(tx, s.orgId, by(s), f.id ? 'purpose.updated' : 'purpose.created', `purpose:${f.code}`, { basis: f.legal_basis, clause: f.clause || null, tracking: f.tracking, retention_days: f.retention_days })
  })
  return { ok: 'Saved. Publish the notice again so people see this change.' }
})
export const saveTexts = staffAction('manage', async (s, form) => {
  const f = read({ lang: z.string().refine(l => Object.hasOwn(LANGUAGES, l)), intro: text(4000), reviewed: tick }, form)
  const strings = STRINGS[f.lang] ? {} : Object.fromEntries((Object.keys(STRINGS.en) as StringKey[]).map(k => [k, String(form.get(`s_${k}`) ?? '').trim().slice(0, 1000)]))
  await withOrg(s.orgId, async tx => {
    await tx.rows(`INSERT INTO notice_drafts (org_id, texts) VALUES ($1, jsonb_build_object($2::text, $3::jsonb)) ON CONFLICT (org_id) DO UPDATE SET texts = notice_drafts.texts || excluded.texts, updated_at = now()`, [s.orgId, f.lang, { intro: f.intro, strings, reviewed: f.reviewed }])
    if (f.lang !== 'en') for (const p of await tx.rows('SELECT id FROM purposes WHERE org_id = $1 AND active', [s.orgId])) {
      const g = (k: string) => String(form.get(`${k}_${p.id}`) ?? '').trim().slice(0, 2000)
      await tx.rows('UPDATE purposes SET translations = translations || jsonb_build_object($3::text, $4::jsonb) WHERE org_id = $1 AND id = $2', [s.orgId, p.id, f.lang, { name: g('name'), description: g('desc'), data_items: list(g('items')) }])
    }
    await audit(tx, s.orgId, by(s), 'notice.draft_saved', `language:${f.lang}`, { reviewed: f.reviewed })
  })
  return { ok: 'Saved as a draft. Publish the notice to make it live.' }
})
export const publish = staffAction('manage', async s => {
  const n = await withOrg(s.orgId, tx => publishNotice(tx, s.orgId, by(s)))
  return { ok: `Version ${n.version} is live.` }
})

// ── People ──
export const findPerson = staffAction('handle', async (s, form) => {
  const c = parseContact(read({ contact: text(254) }, form).contact), h = contactHash(s.orgId, c)
  const p = await withOrg(s.orgId, tx => tx.one('SELECT id FROM principals WHERE org_id = $1 AND (contact_hash = $2 OR guardian_contact_hash = $2) ORDER BY contact_hash IS NULL LIMIT 1', [s.orgId, h]))
  if (!p) throw new UserError('Nobody with that exact email or mobile number.')
  redirect(`/app/people/${p.id}`)
})
/** Section 5(2): tell existing customers about data you already hold. */
export const importPeople = staffAction('manage', async (s, form) => {
  const f = read({ rows: text(300_000), attest: z.literal('on', 'please confirm the statement') }, form), codes = z.array(z.string()).parse(form.getAll('codes'))
  const seen = new Set<string>()
  const people = f.rows.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const [name, contact, ref] = l.split(/[,\t]/).map(x => x.trim())
    if (!name || !contact) throw new UserError(`Line ${i + 1}: write name, then a comma, then email or mobile.`)
    try { return { name: name.slice(0, 120), contact: parseContact(contact), ref: ref?.slice(0, 200) } } catch { throw new UserError(`Line ${i + 1}: "${contact}" is not a valid email or mobile number.`) }
  }).filter(p => !seen.has(p.contact.value) && seen.add(p.contact.value))
  if (people.length > 1000) throw new UserError('Import at most 1,000 people at a time.')
  const added = await withOrg(s.orgId, async tx => {
    const notice = await latestNotice(tx, s.orgId)
    if (!notice) throw new UserError('Publish your notice first.')
    const known = new Set((await tx.rows('SELECT contact_hash FROM principals WHERE org_id = $1 AND contact_hash = ANY($2)', [s.orgId, people.map(p => contactHash(s.orgId, p.contact))])).map(r => r.contact_hash))
    const fresh = people.filter(p => !known.has(contactHash(s.orgId, p.contact)))
    await assertCanAdd(tx, s.orgId, fresh.length)
    for (const p of fresh) {
      const row = await createPrincipal(tx, s.orgId, { name: p.name, contact: p.contact, verified: false, language: 'en', externalRef: p.ref })
      if (codes.length) await recordConsent(tx, s.orgId, row.id, notice, 'en', Object.fromEntries(codes.map(c => [c, true])), { actor: 'business', source: 'staff', identityMethod: 'legacy_consent_attested' })
      await queueMessage(tx, s.orgId, row.id, 'legacy_notice', { ...addressOf(s.orgId, row)!, subject: `${s.org.name}: how we use your personal data`, text: `${s.org.legal_name} holds personal data about you. See what we hold and why, change or withdraw your consent, use your rights, and find out how to complain to the Data Protection Board of India: ${APP_URL}/p/${s.org.slug}` })
    }
    await audit(tx, s.orgId, by(s), 'people.imported', `notice:${notice.id}`, { count: fresh.length, skipped: people.length - fresh.length, attested_purposes: codes })
    return fresh.length
  })
  return { ok: `${added} people added. ${people.length - added} were already here. Notices are being sent.` }
})
export const verifyGuardian = staffAction('handle', async (s, form) => {
  const f = read({ id, method: z.enum(Object.keys(GUARDIAN_METHODS) as [GuardianMethod]), reference: optional(200), result: z.enum(['verified', 'rejected']) }, form)
  await withOrg(s.orgId, tx => setGuardian(tx, s.orgId, f.id, f.result, f.method, f.reference, by(s)))
  return { ok: 'Saved.' }
})
export const setHold = staffAction('manage', async (s, form) => {
  const f = read({ id, reason: optional(500) }, form)
  await withOrg(s.orgId, async tx => {
    await tx.rows('UPDATE principals SET legal_hold_reason = $3, erasure_due_at = NULL, erasure_notice_at = NULL WHERE org_id = $1 AND id = $2 AND erased_at IS NULL', [s.orgId, f.id, f.reason || null])
    await audit(tx, s.orgId, by(s), f.reason ? 'hold.set' : 'hold.removed', `principal:${f.id}`)
  })
  return { ok: f.reason ? 'Legal hold is on.' : 'Legal hold removed.' }
})
export const erase = staffAction('manage', async (s, form) => {
  const f = read({ id, confirm: z.literal('ERASE', 'type ERASE to continue') }, form)
  await withOrg(s.orgId, tx => erasePrincipal(tx, s.orgId, f.id, by(s), 'staff_decision'))
  return { ok: 'Erased.' }
})

// ── Requests ──
export const takeRequest = staffAction('handle', async (s, form) => {
  const f = read({ id }, form)
  await withOrg(s.orgId, async tx => {
    if (await tx.one(`UPDATE requests SET status = 'in_progress', assigned_to = $3 WHERE org_id = $1 AND id = $2 AND closed_at IS NULL RETURNING id`, [s.orgId, f.id, s.userId])) await audit(tx, s.orgId, by(s), 'request.assigned', `request:${f.id}`)
  })
  return { ok: 'Assigned to you.' }
})
export const answerRequest = staffAction('handle', async (s, form) => {
  const f = read({ id, outcome: z.enum(['resolved', 'rejected']), response: text(5000), name: optional(120) }, form)
  await withOrg(s.orgId, async tx => {
    const r = await tx.one('SELECT kind FROM requests WHERE org_id = $1 AND id = $2', [s.orgId, f.id])
    if (r?.kind === 'erasure' && f.outcome === 'resolved' && !can(s.role, 'manage')) throw new UserError('Only an owner, admin or DPO can approve an erasure.')
    await closeRequest(tx, s.orgId, f.id, f.outcome, f.response, by(s), { name: f.name || undefined })
  })
  return { ok: 'Closed. The answer is being sent.' }
})

// ── Breaches ──
const ist = z.union([z.literal(''), z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)]).default('').transform(v => v ? new Date(v + ':00+05:30') : null)
export const saveBreach = staffAction('manage', async (s, form) => {
  const f = read({ id: id.optional(), title: text(200), nature: text(4000), extent: optional(4000), location: optional(1000), occurred_at: ist, aware_at: ist, impact: optional(4000), cause: optional(4000), mitigation: optional(4000), safety_steps: optional(4000), prevention: optional(4000), board_reference: optional(200) }, form)
  if (!f.aware_at || f.aware_at > new Date()) throw new UserError('Enter when you became aware. It cannot be in the future.')
  const v = [f.title, f.nature, f.extent, f.location, f.occurred_at, f.aware_at, f.impact, f.cause, f.mitigation, f.safety_steps, f.prevention, f.board_reference]
  const out = await withOrg(s.orgId, async tx => {
    const r = f.id ? await tx.one(`UPDATE breaches SET title=$3, nature=$4, extent=$5, location=$6, occurred_at=$7, aware_at=$8, impact=$9, cause=$10, mitigation=$11, safety_steps=$12, prevention=$13, board_reference=$14 WHERE org_id=$1 AND id=$2 AND closed_at IS NULL RETURNING *`, [s.orgId, f.id, ...v])
      : await tx.one(`INSERT INTO breaches (org_id, ref, title, nature, extent, location, occurred_at, aware_at, impact, cause, mitigation, safety_steps, prevention, board_reference) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`, [s.orgId, newRef('BR'), ...v])
    if (!r) throw new UserError('This breach is closed.')
    await audit(tx, s.orgId, by(s), f.id ? 'breach.updated' : 'breach.opened', `breach:${r.id}`, { ref: r.ref, aware_at: f.aware_at, content_sha256: sha256(JSON.stringify(v)) })
    return r
  })
  if (!f.id) redirect(`/app/breaches/${out.id}`)
  return { ok: 'Saved.' }
})
export const breachStep = staffAction('manage', async (s, form) => {
  const f = read({ id, step: z.enum(['board_initial', 'board_detailed', 'close']) }, form)
  await withOrg(s.orgId, async tx => {
    const b = await tx.one('SELECT * FROM breaches WHERE org_id = $1 AND id = $2 FOR UPDATE', [s.orgId, f.id])
    if (!b || b.closed_at) throw new UserError('This breach is closed.')
    if (f.step === 'close' && !(b.board_initial_at && b.board_detailed_at && b.principals_notified_at)) throw new UserError('First tell the Board, send the detailed report and notify the people affected.')
    const col = { board_initial: 'board_initial_at', board_detailed: 'board_detailed_at', close: 'closed_at' }[f.step]
    await tx.rows(`UPDATE breaches SET ${col} = coalesce(${col}, now()) WHERE org_id = $1 AND id = $2`, [s.orgId, f.id])
    await audit(tx, s.orgId, by(s), `breach.${f.step}`, `breach:${f.id}`, { ref: b.ref })
  })
  return { ok: 'Recorded.' }
})
export const breachNotify = staffAction('manage', async (s, form) => {
  const f = read({ id, purpose: optional(60) }, form)
  return { ok: `Notices to ${await withOrg(s.orgId, tx => notifyPeople(tx, s.orgId, f.id, f.purpose || null, by(s)))} people are being sent.` }
})

// ── Vendors, assessments, safeguards ──
export const saveVendor = staffAction('manage', async (s, form) => {
  const f = read({ id: id.optional(), name: text(200), service: text(300), cancel_links: tick, recipient_type: z.enum(['processor', 'fiduciary']), contact_email: z.union([z.literal(''), email]).default(''), country: text(80), signed: date, expires: date, reviewed: date, notes: optional(2000), notify: z.enum(['manual', 'email', 'webhook']), hook_url: optional(500), active: tick }, form)
  if (f.notify === 'email' && !f.contact_email) throw new UserError('Add the vendor’s privacy contact email, because we send the tasks there.')
  const hook = f.notify === 'webhook' ? checkWebhookUrl(f.hook_url) : null
  let secret: string | undefined
  const v = [f.name, f.service, f.recipient_type, f.contact_email, f.country, f.signed, f.expires, f.reviewed, f.notes]
  await withOrg(s.orgId, async tx => {
    const r = f.id ? await tx.one(`UPDATE processors SET name=$3, service=$4, recipient_type=$5, contact_email=$6, country=$7, contract_signed_on=$8, contract_expires_on=$9, security_reviewed_on=$10, notes=$11, active=$12, notify='manual', link_nonce = CASE WHEN contact_email = $6 THEN link_nonce ELSE gen_random_uuid()::text END WHERE org_id=$1 AND id=$2 RETURNING id`, [s.orgId, f.id, ...v, f.active])
      : await tx.one('INSERT INTO processors (org_id, name, service, recipient_type, contact_email, country, contract_signed_on, contract_expires_on, security_reviewed_on, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', [s.orgId, ...v])
    if (!r) throw new UserError('Vendor not found.')
    const now = (await tx.one('SELECT hook_url FROM processors WHERE org_id = $1 AND id = $2', [s.orgId, r.id]))!
    if (now.hook_url !== hook) {
      // A new address gets a new secret, so the old system can no longer be trusted.
      secret = hook ? newToken('vsec_') : undefined
      await tx.rows(`UPDATE processors SET notify = $3, hook_url = $4, hook_secret_enc = $5 WHERE org_id = $1 AND id = $2`, [s.orgId, r.id, f.notify, hook, secret ? encrypt(secret, s.orgId) : null])
    } else await tx.rows('UPDATE processors SET notify = $3 WHERE org_id = $1 AND id = $2', [s.orgId, r.id, f.notify])
    if (f.cancel_links) await tx.rows('UPDATE processors SET link_nonce = $3 WHERE org_id = $1 AND id = $2', [s.orgId, r.id, newNonce()])
    await audit(tx, s.orgId, by(s), f.id ? 'vendor.updated' : 'vendor.created', `vendor:${r.id}`, { signed: f.signed, expires: f.expires, notify: f.notify })
  })
  return { ok: 'Saved. Link this vendor to the purposes it helps with.', secret }
})
export const confirmTask = staffAction('handle', async (s, form) => {
  const f = read({ vendor: id, kind: z.enum(['stop_processing', 'erase']), until: z.string().regex(/^\d{4}-\d\d-\d\d [\d:.+-]{8,30}$/) }, form)
  const n = await withOrg(s.orgId, async tx => {
    const open = await tx.rows('SELECT id FROM processor_tasks WHERE org_id = $1 AND processor_id = $2 AND kind = $3 AND confirmed_at IS NULL AND created_at <= $4::timestamptz', [s.orgId, f.vendor, f.kind, f.until])
    return confirmTasks(tx, s.orgId, f.vendor, open.map(t => t.id), by(s), 'staff')
  })
  return { ok: `${n} confirmed.` }
})
// ── Data map ──
export const saveAsset = staffAction('manage', async (s, form) => {
  const f = read({ id: id.optional(), name: text(120), kind: z.enum(Object.keys(ASSET_KINDS) as [keyof typeof ASSET_KINDS]), processor_id: z.union([z.literal(''), id]).default('').transform(v => v || null), country: text(80), source: optional(200), owner: optional(120), data_items: text(2000), erase_steps: optional(2000) }, form)
  const v = [f.name, f.kind, f.processor_id, f.country, f.source, f.owner, list(f.data_items), z.array(z.string().max(60)).parse(form.getAll('purposes')), f.erase_steps]
  await withOrg(s.orgId, async tx => {
    if (await tx.one('SELECT 1 FROM data_assets WHERE org_id = $1 AND name = $2 AND id IS DISTINCT FROM $3::uuid', [s.orgId, f.name, f.id ?? null])) throw new UserError('That place is already on the map.')
    if (f.processor_id && !await tx.one('SELECT 1 FROM processors WHERE org_id = $1 AND id = $2', [s.orgId, f.processor_id])) throw new UserError('Vendor not found.')
    const r = f.id ? await tx.one('UPDATE data_assets SET name=$3, kind=$4, processor_id=$5, country=$6, source=$7, owner=$8, data_items=$9, purpose_codes=$10, erase_steps=$11 WHERE org_id=$1 AND id=$2 RETURNING id', [s.orgId, f.id, ...v])
      : await tx.one('INSERT INTO data_assets (org_id, name, kind, processor_id, country, source, owner, data_items, purpose_codes, erase_steps) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', [s.orgId, ...v])
    if (!r) throw new UserError('Place not found.')
    await audit(tx, s.orgId, by(s), f.id ? 'datamap.updated' : 'datamap.added', `asset:${r.id}`)
  })
  return { ok: 'Saved.' }
})
export const removeAsset = staffAction('manage', async (s, form) => {
  const f = read({ id }, form)
  await withOrg(s.orgId, async tx => { await tx.rows('DELETE FROM data_assets WHERE org_id = $1 AND id = $2', [s.orgId, f.id]); await audit(tx, s.orgId, by(s), 'datamap.removed', `asset:${f.id}`) })
  return { ok: 'Removed.' }
})
export const addSuggested = staffAction('manage', async s => {
  const n = await withOrg(s.orgId, async tx => {
    const places = suggestedAssets(s.org.industry, await tx.rows('SELECT * FROM purposes WHERE org_id = $1', [s.orgId]) as never)
    for (const a of places) await tx.rows(`INSERT INTO data_assets (org_id, name, kind, source, data_items, purpose_codes, erase_steps) VALUES ($1,$2,$3,'The person',$4,$5,$6) ON CONFLICT DO NOTHING`, [s.orgId, a.name, a.kind, a.data_items, a.purpose_codes, a.erase_steps])
    await audit(tx, s.orgId, by(s), 'datamap.started', 'datamap', { places: places.length })
    return places.length
  })
  return { ok: `${n} places added. Now correct each one.` }
})
export const saveSafeguards = staffAction('manage', async (s, form) => {
  await withOrg(s.orgId, async tx => {
    for (const [code] of SAFEGUARDS) {
      const status = z.enum(['no', 'partial', 'yes']).parse(form.get(`v_${code}`) ?? 'no'), ev = String(form.get(`e_${code}`) ?? '').slice(0, 500)
      await tx.rows('INSERT INTO safeguards (org_id, code, status, evidence) VALUES ($1,$2,$3,$4) ON CONFLICT (org_id, code) DO UPDATE SET status = excluded.status, evidence = excluded.evidence, updated_at = now()', [s.orgId, code, status, ev])
    }
    await audit(tx, s.orgId, by(s), 'safeguards.updated', 'safeguards')
  })
  return { ok: 'Saved.' }
})
export const newAssessment = staffAction('manage', async (s, form) => {
  const f = read({ kind: z.enum(['dpia', 'audit']), title: text(200) }, form)
  const r = await withOrg(s.orgId, async tx => { const x = (await tx.one('INSERT INTO assessments (org_id, kind, title) VALUES ($1,$2,$3) RETURNING id', [s.orgId, f.kind, f.title]))!; await audit(tx, s.orgId, by(s), 'assessment.created', `assessment:${x.id}`, { kind: f.kind }); return x })
  redirect(`/app/assessments/${r.id}`)
})
export const saveAssessment = staffAction('manage', async (s, form) => {
  const f = read({ id, assessor: optional(200), risk: z.enum(['low', 'medium', 'high']), next: date, complete: tick }, form)
  await withOrg(s.orgId, async tx => {
    const a = await tx.one('SELECT * FROM assessments WHERE org_id = $1 AND id = $2 FOR UPDATE', [s.orgId, f.id])
    if (!a || a.status === 'completed') throw new UserError('This assessment is complete and cannot change. Start a new one.')
    const qs = a.kind === 'dpia' ? DPIA_QUESTIONS : AUDIT_QUESTIONS, answers = Object.fromEntries(qs.map(([k]) => [k, String(form.get(`q_${k}`) ?? '').trim().slice(0, 8000)]))
    if (f.complete && (!f.assessor || Object.values(answers).some(v => !v))) throw new UserError('Answer every question and name the assessor before completing.')
    await tx.rows(`UPDATE assessments SET answers = $3, assessor = $4, risk = $5, next_due_on = $6, status = $7, completed_at = CASE WHEN $7 = 'completed' THEN now() END WHERE org_id = $1 AND id = $2`, [s.orgId, f.id, answers, f.assessor, f.risk, f.next, f.complete ? 'completed' : 'draft'])
    await audit(tx, s.orgId, by(s), f.complete ? 'assessment.completed' : 'assessment.saved', `assessment:${f.id}`, { risk: f.risk, content_sha256: sha256(JSON.stringify(answers)) })
  })
  return { ok: 'Saved.' }
})

// ── Developers ──
export const createKey = staffAction('admin', async (s, form) => {
  const f = read({ name: text(80) }, form), key = newToken('ck_')
  const r = (await control.one('INSERT INTO api_keys (org_id, name, prefix, key_hash) VALUES ($1,$2,$3,$4) RETURNING id', [s.orgId, f.name, key.slice(0, 9), sha256(key)]))!
  await withOrg(s.orgId, tx => audit(tx, s.orgId, by(s), 'api_key.created', `key:${r.id}`))
  return { ok: 'Key created.', secret: key }
})
export const revokeKey = staffAction('admin', async (s, form) => {
  const f = read({ id }, form)
  await control.rows('UPDATE api_keys SET revoked_at = now() WHERE org_id = $1 AND id = $2 AND revoked_at IS NULL', [s.orgId, f.id])
  await withOrg(s.orgId, tx => audit(tx, s.orgId, by(s), 'api_key.revoked', `key:${f.id}`))
  return { ok: 'Revoked.' }
})
export const addWebhook = staffAction('admin', async (s, form) => {
  const url = checkWebhookUrl(read({ url: text(500) }, form).url), secret = newToken('whsec_')
  await withOrg(s.orgId, async tx => {
    if ((await tx.one('SELECT count(*) AS n FROM webhooks WHERE org_id = $1', [s.orgId]))!.n >= 10) throw new UserError('You can add up to 10 webhooks.')
    const w = (await tx.one('INSERT INTO webhooks (org_id, url, secret_enc) VALUES ($1,$2,$3) RETURNING id', [s.orgId, url, encrypt(secret, s.orgId)]))!
    await audit(tx, s.orgId, by(s), 'webhook.created', `webhook:${w.id}`)
  })
  return { ok: 'Webhook added.', secret }
})
export const removeWebhook = staffAction('admin', async (s, form) => {
  const f = read({ id }, form)
  await withOrg(s.orgId, async tx => { await tx.rows('DELETE FROM webhooks WHERE org_id = $1 AND id = $2', [s.orgId, f.id]); await audit(tx, s.orgId, by(s), 'webhook.removed', `webhook:${f.id}`) })
  return { ok: 'Removed.' }
})
export const saveOrigins = staffAction('admin', async (s, form) => {
  const origins = list(String(form.get('origins') ?? '')).map(o => {
    let u: URL
    try { u = new URL(o) } catch { throw new UserError(`"${o}" is not a web address.`) }
    if (u.protocol !== 'https:' && !/(^|\.)localhost$/.test(u.hostname)) throw new UserError('Websites must start with https://')
    return u.origin
  })
  if (origins.length > 20) throw new UserError('Add at most 20 websites.')
  await control.rows('UPDATE organisations SET allowed_origins = $2 WHERE id = $1', [s.orgId, origins])
  await withOrg(s.orgId, tx => audit(tx, s.orgId, by(s), 'settings.origins', 'settings', { origins }))
  return { ok: 'Saved.' }
})

// ── Settings, team, billing ──
export const saveSettings = staffAction('admin', async (s, form) => {
  const f = read({ name: text(100), legal_name: text(200), address: text(500), contact_name: text(120), contact_email: email, contact_phone: optional(40), contact_is_dpo: tick, board_complaint_url: z.url({ protocol: /^https$/, error: 'must be a full https:// address' }), is_significant: tick, allow_children: tick, auto_erase: tick, age_check: tick, guardian_check_url: z.union([z.literal(''), z.url({ protocol: /^https$/, error: 'must be a full https:// address' })]).default(''), request_sla_days: z.coerce.number().int().min(1).max(90) }, form)
  if (f.is_significant && !f.contact_is_dpo) throw new UserError('A Significant Data Fiduciary must appoint a Data Protection Officer based in India (section 10).')
  await control.rows('UPDATE organisations SET name=$2, legal_name=$3, address=$4, contact_name=$5, contact_email=$6, contact_phone=$7, contact_is_dpo=$8, board_complaint_url=$9, is_significant=$10, allow_children=$11, auto_erase=$12, request_sla_days=$13, age_check=$14, guardian_check_url=$15 WHERE id=$1',
    [s.orgId, f.name, f.legal_name, f.address, f.contact_name, f.contact_email, f.contact_phone, f.contact_is_dpo, f.board_complaint_url, f.is_significant, f.allow_children, f.auto_erase, f.request_sla_days, f.age_check, f.guardian_check_url])
  await withOrg(s.orgId, tx => audit(tx, s.orgId, by(s), 'settings.updated', 'settings', { is_significant: f.is_significant, allow_children: f.allow_children, auto_erase: f.auto_erase, age_check: f.age_check, sla: f.request_sla_days }))
  return { ok: 'Saved. Publish the notice again if your name, address or contact changed.' }
})
export const invite = staffAction('admin', async (s, form) => {
  const f = read({ email, role: z.enum(['owner', 'admin', 'dpo', 'agent', 'auditor']) }, form)
  if (f.role === 'owner' && s.role !== 'owner') throw new UserError('Only an owner can add another owner.')
  await rateLimit('team-invite', s.orgId, 50, 86400)
  const token = newToken()
  await control.rows(`INSERT INTO user_tokens (token_hash, kind, org_id, email, role, expires_at) VALUES ($1,'invite',$2,$3,$4, now() + interval '3 days')`, [sha256(token), s.orgId, f.email, f.role])
  await deliver({ channel: 'email', to: f.email, subject: `Join ${s.org.name} on ${APP_NAME}`, text: `${s.name} invited you to help manage privacy for ${s.org.name}.\n\n${APP_URL}/invite?token=${token}\n\nThis link works for 3 days.` })
  await withOrg(s.orgId, tx => audit(tx, s.orgId, by(s), 'team.invited', 'team', { role: f.role }))
  return { ok: 'Invitation sent.' }
})
export const setRole = staffAction('admin', async (s, form) => {
  const f = read({ user: id, role: z.enum(['owner', 'admin', 'dpo', 'agent', 'auditor', 'remove']) }, form)
  await withOrg(s.orgId, async tx => {
    await tx.rows('SELECT pg_advisory_xact_lock(hashtextextended($1, 9))', [s.orgId])
    const m = await tx.one<{ role: Role }>('SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2', [s.orgId, f.user])
    if (!m) throw new UserError('Not found.')
    if ((m.role === 'owner' || f.role === 'owner') && s.role !== 'owner') throw new UserError('Only an owner can do this.')
    if (m.role === 'owner' && f.role !== 'owner' && (await tx.one(`SELECT count(*) AS n FROM memberships WHERE org_id = $1 AND role = 'owner'`, [s.orgId]))!.n < 2) throw new UserError('There must always be one owner.')
    if (f.role === 'remove') {
      await tx.rows('DELETE FROM memberships WHERE org_id = $1 AND user_id = $2', [s.orgId, f.user])
      await tx.rows('DELETE FROM sessions WHERE org_id = $1 AND user_id = $2', [s.orgId, f.user])
    } else await tx.rows('UPDATE memberships SET role = $3 WHERE org_id = $1 AND user_id = $2', [s.orgId, f.user, f.role])
    await audit(tx, s.orgId, by(s), 'team.changed', `user:${f.user}`, { from: m.role, to: f.role })
  })
  return { ok: 'Saved.' }
})
export const buy = staffAction('own', async (s, form) => {
  const { plan } = read({ plan: z.enum(['starter', 'growth']) }, form)
  return { ok: `${PLANS[plan].name} plan for one year.`, link: await createPaymentLink(s.orgId, plan, s.email) }
})
