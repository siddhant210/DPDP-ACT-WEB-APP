import { beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { control, withOrg, type Row } from '@/lib/db'
import { decrypt, encrypt, hashPassword, matchTotp, newTotpSecret, totpAt, verifyPassword, newRecoveryCode, recoveryHash } from '@/lib/crypto'
import { parseContact } from '@/lib/contact'
import { ipFrom } from '@/lib/http'
import { publishNotice } from '@/lib/domain/notice'
import { currentConsents, mayProcess, recordConsent, withdrawConsent } from '@/lib/domain/consent'
import { createDependent, createPrincipal, erasePrincipal, findByContact } from '@/lib/domain/principals'
import { accessSummary, closeRequest, openRequest } from '@/lib/domain/requests'
import { notifyPeople } from '@/lib/domain/breach'
import { runRetention, sendMessages, sendWebhooks } from '@/lib/domain/jobs'
import { checkWebhookUrl, isPublicIp, postWebhook } from '@/lib/domain/webhooks'
import { confirmBySystem, taskMac, tellVendors, vendorFromLink, vendorLink, whoOf } from '@/lib/domain/vendors'
import { noticeAdults } from '@/lib/domain/jobs'
import { missingFor } from '@/lib/domain/notice'
import { ageOf, plausibleBirth } from '@/lib/age'
import { findPersonalData, mapGaps, suggestedAssets } from '@/lib/datamap'
import { DRAFTS } from '@/lib/drafts'
import { STRINGS } from '@/lib/i18n'

const me = { actor: 'principal', source: 'portal', identityMethod: 'otp_email' } as const
const staff = { type: 'staff', id: '00000000-0000-4000-8000-000000000001' } as const
let a: string, b: string, notice: Row, vendor: string
const owner = async (sql: string, args: unknown[] = []) => {
  const c = new pg.Client({ connectionString: process.env.TEST_OWNER_URL }); await c.connect()
  try { return (await c.query(sql, args)).rows } finally { await c.end() }
}
let n = 0
const person = (org = a) => withOrg(org, tx => createPrincipal(tx, org, { name: 'Asha Rao', contact: parseContact(`p${++n}@example.com`), verified: true, language: 'en', externalRef: `c${n}` }))

async function newOrg(slug: string) {
  const o = (await control.one(`INSERT INTO organisations (slug, name, legal_name, industry, address, contact_name, contact_email, board_complaint_url)
    VALUES ($1,$1,$1,'other','1 Road','Priv Officer','p@x.in','https://board.example') RETURNING id`, [slug]))!.id
  await withOrg(o, async tx => {
    const v = (await tx.one(`INSERT INTO processors (org_id, name, service) VALUES ($1,'MailCo','Email') RETURNING id`, [o]))!.id
    if (slug === 'org-a') vendor = v
    for (const [code, basis, ads, days] of [['service', 'consent', false, 100], ['ads', 'consent', true, 10], ['legal', 'legitimate_use', false, 5]] as const)
      await tx.rows(`INSERT INTO purposes (org_id, code, name, description, data_items, legal_basis, legitimate_use_clause, tracking_or_ads, retention_days, processor_ids) VALUES ($1,$2,$2,'d','{Name}',$3,$4,$5,$6,$7)`,
        [o, code, basis, basis === 'consent' ? null : '7(d)', ads, days, [v]])
    await tx.rows(`INSERT INTO notice_drafts (org_id, texts) VALUES ($1, '{"en":{"intro":"Hello"}}')`, [o])
  })
  return o
}
beforeAll(async () => {
  a = await newOrg('org-a'); b = await newOrg('org-b')
  notice = await withOrg(a, tx => publishNotice(tx, a, staff))
})

describe('tenant isolation', () => {
  it('hides every tenant row from other organisations and when no organisation is set', async () => {
    const p = await person()
    expect(await withOrg(b, tx => tx.rows('SELECT * FROM principals WHERE id = $1', [p.id]))).toEqual([])
    expect(await control.rows('SELECT * FROM principals')).toEqual([])
    expect(await withOrg(b, tx => tx.rows('SELECT * FROM current_consents WHERE org_id = $1', [a]))).toEqual([])
    await expect(withOrg(b, tx => tx.rows('INSERT INTO notice_drafts (org_id) VALUES ($1)', [a]))).rejects.toThrow(/row-level security/)
  })
  it('protects every table that has an org_id, apart from the known control tables', async () => {
    const open = await owner(`SELECT c.relname FROM pg_class c JOIN pg_attribute x ON x.attrelid = c.oid AND x.attname = 'org_id' WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND NOT (c.relrowsecurity AND c.relforcerowsecurity) ORDER BY 1`)
    expect(open.map(r => r.relname)).toEqual(['agreement_acceptances', 'api_keys', 'memberships', 'payments', 'sessions', 'user_tokens'])
  })
})

describe('consent', () => {
  it('records each choice, never assumes yes, and withdraws', async () => {
    const p = await person()
    await withOrg(a, async tx => {
      expect((await mayProcess(tx, a, p, 'service')).allowed).toBe(false)
      expect(await recordConsent(tx, a, p.id, notice, 'en', { service: true, ads: false }, me)).toBeTruthy()
      expect(await recordConsent(tx, a, p.id, notice, 'en', { service: true, ads: false }, me)).toBeNull()
      expect((await mayProcess(tx, a, p, 'service')).allowed).toBe(true)
      expect((await mayProcess(tx, a, p, 'ads')).reason).toBe('consent_declined')
      expect((await mayProcess(tx, a, p, 'legal')).reason).toBe('legitimate_use')
      await withdrawConsent(tx, a, p.id, 'all', me)
      expect((await mayProcess(tx, a, p, 'service')).reason).toBe('consent_withdrawn')
      expect(await tx.rows('SELECT kind, purpose_code FROM processor_tasks WHERE principal_id = $1', [p.id])).toEqual([{ kind: 'stop_processing', purpose_code: 'service' }])
    })
  })
  it('still lets people withdraw after the purpose is removed', async () => {
    const p = await person()
    await withOrg(a, async tx => {
      await recordConsent(tx, a, p.id, notice, 'en', { service: true }, me)
      await tx.rows(`UPDATE purposes SET active = false WHERE org_id = $1 AND code = 'service'`, [a])
      expect(await withdrawConsent(tx, a, p.id, ['service'], me)).toBeTruthy()
      await tx.rows(`UPDATE purposes SET active = true WHERE org_id = $1 AND code = 'service'`, [a])
    })
  })
  it('refuses unknown purposes, legitimate uses and unpublished languages', async () => {
    const p = await person()
    for (const [lang, c] of [['en', { nope: true }], ['en', { legal: true }], ['ta', { service: true }]] as const)
      await expect(withOrg(a, tx => recordConsent(tx, a, p.id, notice, lang, c as unknown as Record<string, boolean>, me))).rejects.toThrow()
  })
  it('blocks children until the guardian is verified, and always blocks tracking', async () => {
    const p = await withOrg(a, tx => createDependent(tx, a, { name: 'Kid', category: 'child', language: 'en', guardian: { name: 'Mum', relationship: 'Mother', contact: parseContact('mum@example.com') } }))
    const how = { ...me, actor: 'guardian' } as const
    await expect(withOrg(a, tx => recordConsent(tx, a, p.id, notice, 'en', { ads: true }, how))).rejects.toThrow(/children/)
    await withOrg(a, async tx => {
      await recordConsent(tx, a, p.id, notice, 'en', { service: true }, how)
      expect((await mayProcess(tx, a, p, 'service')).reason).toBe('guardian_not_verified')
      expect((await mayProcess(tx, a, { ...p, guardian_status: 'verified' }, 'service')).allowed).toBe(true)
      expect((await mayProcess(tx, a, { ...p, guardian_status: 'verified' }, 'ads')).allowed).toBe(false)
    })
  })
})

describe('tamper evidence', () => {
  it('refuses edits by the app and by the owner', async () => {
    for (const t of ['audit_log', 'consent_events', 'notice_versions', 'agreement_acceptances']) {
      await expect(withOrg(a, tx => tx.rows(`DELETE FROM ${t}`))).rejects.toThrow(/permission denied/)
      await expect(owner(`TRUNCATE ${t} CASCADE`)).rejects.toThrow(/append-only/)
    }
    await expect(withOrg(a, tx => tx.rows('ALTER TABLE audit_log DISABLE TRIGGER ALL'))).rejects.toThrow(/owner/)
  })
  it('keeps one unbroken chain when many people consent at the same moment', async () => {
    const ps = await Promise.all(Array.from({ length: 12 }, () => person()))
    await Promise.all(ps.map(p => withOrg(a, tx => recordConsent(tx, a, p.id, notice, 'en', { service: true }, me))))
    expect(await withOrg(a, tx => tx.rows('SELECT * FROM verify_history($1)', [a]))).toEqual([])
  })
  it('detects history changed by a database administrator', async () => {
    const o = await newOrg('org-t'), nv = await withOrg(o, tx => publishNotice(tx, o, staff)), p = await person(o)
    await withOrg(o, tx => recordConsent(tx, o, p.id, nv, 'en', { service: false, ads: false }, me))
    const check = () => withOrg(o, tx => tx.rows('SELECT * FROM verify_history($1)', [o]))
    expect(await check()).toEqual([])
    await owner(`ALTER TABLE consent_events DISABLE TRIGGER append_only`)
    await owner(`UPDATE consent_events SET action = 'granted' WHERE org_id = $1 AND purpose_code = 'ads'`, [o])
    expect((await check()).length).toBe(1)
    await owner(`DELETE FROM consent_events WHERE org_id = $1 AND purpose_code = 'ads'`, [o])
    expect((await check())[0].problem).toMatch(/missing/)
    await owner(`ALTER TABLE consent_events ENABLE TRIGGER append_only`)
  })
})

describe('rights', () => {
  it('erases the person everywhere but keeps the proof intact', async () => {
    const p = await person(), contact = parseContact(`p${n}@example.com`)
    await withOrg(a, async tx => {
      await recordConsent(tx, a, p.id, notice, 'en', { service: true }, me)
      const r = await openRequest(tx, a, p.id, 'erasure', { text: 'please' }, { type: 'principal', id: p.id })
      await closeRequest(tx, a, r.id, 'resolved', 'We erased your data.', staff)
    })
    const [row] = await owner('SELECT * FROM principals WHERE id = $1', [p.id])
    for (const k of ['name_enc', 'contact_enc', 'contact_hash', 'external_ref', 'nominee_enc']) expect(row[k]).toBeNull()
    expect(await owner('SELECT 1 FROM requests WHERE principal_id = $1 AND coalesce(details_enc, response_enc) IS NOT NULL', [p.id])).toEqual([])
    const [task] = await owner(`SELECT who_enc FROM processor_tasks WHERE principal_id = $1 AND kind = 'erase'`, [p.id])
    expect(whoOf(task.who_enc, a).contact).toBe(contact.value) // the vendor must know whom to erase
    await withOrg(a, async tx => {
      expect(await findByContact(tx, a, contact)).toBeUndefined()
      expect((await currentConsents(tx, a, p.id)).every(c => c.action !== 'granted')).toBe(true)
      expect(await tx.rows('SELECT * FROM verify_history($1)', [a])).toEqual([])
    })
    expect(JSON.stringify(await owner('SELECT * FROM audit_log'))).not.toMatch(/Asha|example\.com/)
  })
  it('respects legal hold', async () => {
    const p = await person()
    await expect(withOrg(a, async tx => {
      await tx.rows(`UPDATE principals SET legal_hold_reason = 'court' WHERE id = $1`, [p.id])
      await erasePrincipal(tx, a, p.id, staff, 'x')
    })).rejects.toThrow(/legal hold/)
  })
  it('gives a section 11 summary naming recipients', async () => {
    const p = await person()
    const s = await withOrg(a, async tx => { await recordConsent(tx, a, p.id, notice, 'en', { service: true }, me); return accessSummary(tx, a, p.id) })
    expect(s.person.name).toBe('Asha Rao')
    expect(s.processing.find(x => x.purpose === 'service')!.shared_with[0].name).toBe('MailCo')
  })
})

describe('retention', () => {
  it('warns first, waits 48 hours after the warning was sent, and lets contact cancel it', async () => {
    const o = await newOrg('org-r'), nv = await withOrg(o, tx => publishNotice(tx, o, staff))
    await control.rows('UPDATE organisations SET auto_erase = true WHERE id = $1', [o])
    const [stay, old, ret] = [await person(o), await person(o), await person(o)]
    for (const p of [stay, old, ret]) await withOrg(o, tx => recordConsent(tx, o, p.id, nv, 'en', { service: true }, me))
    await owner(`UPDATE principals SET last_activity_at = now() - interval '99 days' WHERE id = $1`, [stay.id])
    await owner(`UPDATE principals SET last_activity_at = now() - interval '101 days' WHERE id = ANY($1)`, [[old.id, ret.id]])
    const erased = async () => (await owner('SELECT id FROM principals WHERE org_id = $1 AND erased_at IS NOT NULL', [o])).map(r => r.id)
    await runRetention(o)
    expect(await owner('SELECT 1 FROM principals WHERE org_id = $1 AND erasure_due_at IS NOT NULL', [o])).toHaveLength(2)
    await owner(`UPDATE principals SET erasure_due_at = now() - interval '1 hour' WHERE org_id = $1 AND erasure_due_at IS NOT NULL`, [o])
    await runRetention(o)
    expect(await erased()).toEqual([]) // warning never went out, so nothing may be erased
    await sendMessages(o)
    await owner(`UPDATE messages SET sent_at = now() - interval '49 hours' WHERE org_id = $1`, [o])
    await withOrg(o, tx => recordConsent(tx, o, ret.id, nv, 'en', { service: true }, me)) // came back
    await runRetention(o)
    expect(await erased()).toEqual([old.id])
  })
})

describe('breach', () => {
  it('needs complete facts, then notifies only affected people once', async () => {
    const o = await newOrg('org-x'), nv = await withOrg(o, tx => publishNotice(tx, o, staff))
    const [p1, p2] = [await person(o), await person(o)]
    await withOrg(o, async tx => { await recordConsent(tx, o, p1.id, nv, 'en', { ads: true }, me); await recordConsent(tx, o, p2.id, nv, 'en', { ads: false }, me) })
    const id = (await withOrg(o, tx => tx.one(`INSERT INTO breaches (org_id, ref, title, nature, aware_at) VALUES ($1,'BR-1','t','Leak',now()) RETURNING id`, [o])))!.id
    await expect(withOrg(o, tx => notifyPeople(tx, o, id, null, staff))).rejects.toThrow(/fill in/)
    await owner(`UPDATE breaches SET extent='1', impact='spam', mitigation='closed', safety_steps='be careful' WHERE id = $1`, [id])
    expect(await withOrg(o, tx => notifyPeople(tx, o, id, 'ads', staff))).toBe(1)
    await expect(withOrg(o, tx => notifyPeople(tx, o, id, 'ads', staff))).rejects.toThrow(/already/)
  })
})

describe('security helpers', () => {
  it('encrypts per organisation', () => {
    const v = encrypt('secret', a)
    expect(decrypt(v, a)).toBe('secret')
    expect(() => decrypt(v, b)).toThrow()
  })
  it('checks passwords and unknown users', async () => {
    const h = await hashPassword('correct horse')
    expect(await verifyPassword('correct horse', h)).toBe(true)
    expect(await verifyPassword('wrong', h)).toBe(false)
    expect(await verifyPassword('no such user', undefined)).toBe(false)
  })
  it('matches the RFC 6238 test vector and refuses reuse', () => {
    expect(totpAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1)).toBe('287082')
    const s = newTotpSecret(), step = Math.floor(Date.now() / 30000)
    const m = matchTotp(s, totpAt(s, step), 0)!
    expect(m).toBe(step)
    expect(matchTotp(s, totpAt(s, step), m)).toBeNull()
  })
  it('normalises contacts', () => {
    for (const v of ['98765 43210', '09876543210', '+91-98765-43210', '919876543210']) expect(parseContact(v).value).toBe('+919876543210')
    expect(parseContact(' A@Ex.com ').value).toBe('a@ex.com')
    for (const v of ['12345', 'a@b', '4155550100', 'x@y.com\nbcc:z@z.com']) expect(() => parseContact(v)).toThrow()
  })
  it('does not trust spoofed client addresses', () => {
    const h = new Headers({ 'x-forwarded-for': '6.6.6.6, 1.2.3.4' })
    process.env.TRUSTED_PROXY_HOPS = '1'; expect(ipFrom(h)).toBe('1.2.3.4')
    process.env.TRUSTED_PROXY_HOPS = '0'; expect(ipFrom(h)).toBe('direct')
  })
  it('keeps webhooks away from private networks', async () => {
    for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.1.1', '::1', 'fd00::1', '::ffff:10.0.0.1', 'fe80::1', '2002:7f00:1::', '64:ff9b::a00:1']) expect(isPublicIp(ip), ip).toBe(false)
    expect(isPublicIp('8.8.8.8') && isPublicIp('2606:4700::1111')).toBe(true)
    for (const u of ['http://x.com', 'https://localhost', 'https://127.0.0.1', 'https://2130706433', 'https://[::1]', 'https://a:b@x.com', 'https://x.com:5432']) expect(() => checkWebhookUrl(u), u).toThrow()
    await expect(postWebhook('https://localhost.localdomain.', 's', '1', 'e', {})).rejects.toThrow()
  })
  it('delivers webhooks and retries failures', async () => {
    const o = await newOrg('org-w'), nv = await withOrg(o, tx => publishNotice(tx, o, staff)), p = await person(o)
    await withOrg(o, async tx => {
      await tx.rows('INSERT INTO webhooks (org_id, url, secret_enc) VALUES ($1,$2,$3)', [o, 'https://hooks.example.com/x', encrypt('s', o)])
      await recordConsent(tx, o, p.id, nv, 'en', { service: true }, me)
    })
    await sendWebhooks(o, async () => { throw new Error('down') })
    const got: unknown[] = []
    await sendWebhooks(o, async (...x) => { got.push(x) })
    expect(got).toEqual([]) // waits before retrying
    await owner('UPDATE webhook_deliveries SET next_attempt_at = now() WHERE org_id = $1', [o])
    await sendWebhooks(o, async (_u, _s, _i, event, data) => { got.push([event, (data as Row).external_ref]) })
    expect(got).toEqual([['consent.updated', p.external_ref]])
  })
})

describe('telling vendors', () => {
  const setup = async (notify: 'email' | 'webhook') => {
    const o = await newOrg(`vendor-${notify}`)
    const nt = await withOrg(o, tx => publishNotice(tx, o, staff)), p = await person(o)
    const v = (await withOrg(o, tx => tx.one(`UPDATE processors SET contact_email = 'v@vendor.example', hook_url = 'https://vendor.example/h', hook_secret_enc = $2, notify = $3 WHERE org_id = $1 RETURNING *`, [o, encrypt('s3cret', o), notify])))!
    await withOrg(o, async tx => { await recordConsent(tx, o, p.id, nt, 'en', { service: true }, me); await withdrawConsent(tx, o, p.id, 'all', me) })
    const task = () => withOrg(o, tx => tx.one('SELECT * FROM processor_tasks WHERE org_id = $1', [o]))
    return { o, p, v, task }
  }
  it('sends a signed message, retries, and closes a task only when the vendor confirms', async () => {
    const { o, task } = await setup('webhook'), got: any[] = []
    await tellVendors(o, async () => { throw new Error('down') })
    expect(await task()).toMatchObject({ sent_at: null, last_error: 'down', attempts: 1 })
    await tellVendors(o, async (...a) => { got.push(a) }); expect(got).toHaveLength(0) // waits before trying again
    await owner('UPDATE processor_tasks SET next_attempt_at = now() WHERE org_id = $1', [o])
    await tellVendors(o, async (...a) => { got.push(a) })
    const [url, secret, id, event, data] = got[0]
    expect([url, secret, event]).toEqual(['https://vendor.example/h', 's3cret', 'vendor.stop_processing'])
    expect(data.person.name).toBe('Asha Rao')
    expect((await task())!.confirmed_at).toBeNull()
    await expect(confirmBySystem(o, id, taskMac(b, id))).rejects.toThrow(/Not found/)
    expect(data.confirm_url).toContain(`${o}/${id}/${taskMac(o, id)}`)
    await confirmBySystem(o, id, taskMac(o, id))
    expect(await task()).toMatchObject({ who_enc: null, confirmed_via: 'system' })
    await confirmBySystem(o, id, taskMac(o, id)) // calling twice is harmless
  })
  it('emails a private link that expires, can be cancelled and holds no personal data in the email', async () => {
    const { o, v, task } = await setup('email')
    await tellVendors(o); await tellVendors(o)
    const mails = await withOrg(o, tx => tx.rows(`SELECT payload_enc FROM messages WHERE kind = 'vendor_tasks'`))
    expect(mails).toHaveLength(1)
    const body = decrypt(mails[0].payload_enc, o)
    expect(body).not.toContain('Asha Rao'); expect((await task())!.sent_at).toBeTruthy()
    const [, org, ven, exp, mac] = /\/v\/([^/]+)\/([^/]+)\/(\d+)\/([0-9a-f]{64})/.exec(body)!
    const ok = (e = Number(exp), m = mac, x = ven) => withOrg(o, tx => vendorFromLink(tx, org, x, e, m))
    expect(await ok()).toBeTruthy()
    expect(await ok(Number(exp) + 1)).toBeUndefined(); expect(await ok(Number(exp), '0'.repeat(64))).toBeUndefined()
    const old = Number(vendorLink(o, v as never, 1000).split('/').at(-2)); expect(await ok(old, vendorLink(o, v as never, 1000).split('/').at(-1))).toBeUndefined()
    expect(await withOrg(b, tx => vendorFromLink(tx, org, ven, Number(exp), mac))).toBeUndefined()
    await owner('UPDATE processors SET link_nonce = $2 WHERE id = $1', [ven, 'new']); expect(await ok()).toBeUndefined()
  })
})

describe('age', () => {
  it('counts whole years on the date in India', () => {
    const now = new Date('2026-06-14T19:00:00Z') // already 15 June in India
    expect(ageOf('2008-06-15', now)).toBe(18); expect(ageOf('2008-06-16', now)).toBe(17); expect(ageOf('2008-02-29', now)).toBe(18)
    expect(plausibleBirth('2027-01-01', now)).toBe(false); expect(plausibleBirth('1890-01-01', now)).toBe(false)
  })
  it('tells the guardian once when a child turns 18, and erases the date with the person', async () => {
    const add = (birth: string, c: string) => withOrg(a, tx => createDependent(tx, a, { name: 'Kid', category: 'child', language: 'en', birth, guardian: { name: 'Mum', relationship: 'Mother', contact: parseContact(c) } }))
    const grown = await add('2000-01-01', 'g1@example.com'), small = await add(`${new Date().getFullYear() - 5}-01-01`, 'g2@example.com')
    await noticeAdults(a); await noticeAdults(a)
    const sent = await owner(`SELECT principal_id FROM messages WHERE kind = 'turned_18'`)
    expect(sent.map(x => x.principal_id)).toEqual([grown.id])
    await withOrg(a, tx => erasePrincipal(tx, a, small.id, staff, 'test'))
    expect((await owner('SELECT birth_enc FROM principals WHERE id = $1', [small.id]))[0].birth_enc).toBeNull()
  })
})

describe('data map', () => {
  const ps = [{ code: 'x', name: 'Care', data_items: ['Name', 'Phone'], processor_ids: [], active: true }]
  const place = { name: 'File', processor_id: null as string | null, country: 'India', data_items: ['name', 'phone'], purpose_codes: ['x'] }
  it('finds what the notice and the map disagree about', () => {
    expect(mapGaps([place], ps, [])).toEqual([])
    expect(mapGaps([], ps, [])[0]).toMatch(/where you keep/)
    expect(mapGaps([{ ...place, data_items: ['Name', 'Religion'] }], ps, [])).toEqual([expect.stringMatching(/Phone/), expect.stringMatching(/Religion/)])
    expect(mapGaps([place, { ...place, name: 'Old PC', purpose_codes: [] }], ps, [])[0]).toMatch(/no purpose/)
    expect(mapGaps([{ ...place, processor_id: 'v' }], ps, [{ id: 'v', name: 'CloudCo' }])[0]).toMatch(/CloudCo/)
  })
  it('starts from the industry and guesses personal data from headings', () => {
    expect(suggestedAssets('other', [{ ...ps[0], code: 'marketing' }]).map(x => x.name)).toContain('Marketing list')
    expect(findPersonalData('customerName\tDOB\tmobile_no\taadhaar_number,order_total,panel_size,shipping')).toEqual(['Name', 'Date of birth', 'Mobile number', 'Aadhaar number'])
  })
})

describe('draft languages', () => {
  it('stay closed until a fluent speaker has checked them', () => {
    for (const lang of Object.keys(DRAFTS)) {
      expect(Object.keys(DRAFTS[lang])).toEqual(Object.keys(STRINGS.en)); expect(Object.values(DRAFTS[lang]).every(x => x!.trim())).toBe(true)
      const t = { [lang]: { intro: 'x', strings: DRAFTS[lang] } }
      expect(missingFor(lang, t, [])).toEqual(['check by a fluent speaker']); expect(missingFor(lang, { [lang]: { ...t[lang], reviewed: true } }, [])).toEqual([])
    }
  })
})

describe('recovery codes', () => {
  it('are readable, long enough, and tied to one person', () => {
    const c = newRecoveryCode(); expect(c).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/)
    expect(recoveryHash('u1', c.toLowerCase().replace('-', ' '))).toBe(recoveryHash('u1', c)); expect(recoveryHash('u2', c)).not.toBe(recoveryHash('u1', c))
  })
})
