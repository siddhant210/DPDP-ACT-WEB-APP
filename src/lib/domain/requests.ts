import 'server-only'
import { randomInt } from 'node:crypto'
import { audit, type Actor, type Row, type Tx } from '../db'
import { encrypt, open } from '../crypto'
import { UserError } from '../errors'
import { queueMessage } from '../messages'
import { APP_URL } from '../config'
import { currentConsents } from './consent'
import { addressOf, erasePrincipal, reveal, touch } from './principals'
import { emitWebhook } from './webhooks'

export const KINDS = { access: 'Access my data', correction: 'Correct or update my data', erasure: 'Erase my data', nomination: 'Nominate a person', grievance: 'Grievance' } as const
export type Kind = keyof typeof KINDS

export function newRef(prefix: string) {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return `${prefix}-${Array.from({ length: 8 }, () => a[randomInt(a.length)]).join('')}`
}

export async function openRequest(tx: Tx, orgId: string, principalId: string, kind: Kind, details: object, actor: Actor) {
  const n = (await tx.one(`SELECT count(*) AS n FROM requests WHERE org_id = $1 AND principal_id = $2 AND created_at > now() - interval '1 day'`, [orgId, principalId]))!.n
  if (n >= 10) throw new UserError('You have sent many requests today. Please try again tomorrow.', 429)
  const r = (await tx.one(`INSERT INTO requests (org_id, ref, principal_id, kind, details_enc, due_at)
    SELECT $1, $2, $3, $4, $5, now() + make_interval(days => request_sla_days) FROM organisations WHERE id = $1 RETURNING *`,
  [orgId, newRef(kind === 'grievance' ? 'GRV' : 'REQ'), principalId, kind, encrypt(JSON.stringify(details), orgId)]))!
  await touch(tx, orgId, principalId)
  await audit(tx, orgId, actor, `request.${kind}`, `request:${r.id}`, { ref: r.ref, principal: principalId, due_at: r.due_at })
  await emitWebhook(tx, orgId, 'request.created', { ref: r.ref, kind, principal_id: principalId, due_at: r.due_at })
  return r
}

/** Closing always sends the person a written answer. Erasure and correction are carried out here too. */
export async function closeRequest(tx: Tx, orgId: string, id: string, outcome: 'resolved' | 'rejected', response: string, actor: Actor, fix?: { name?: string }) {
  if (response.trim().length < 10) throw new UserError('Write a short answer for the person (at least 10 characters).')
  const r = await tx.one('SELECT * FROM requests WHERE org_id = $1 AND id = $2 FOR UPDATE', [orgId, id])
  if (!r) throw new UserError('Request not found.', 404)
  if (r.closed_at) throw new UserError('This request is already closed.')
  const row = (await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2', [orgId, r.principal_id]))!
  const org = (await tx.one('SELECT name, slug, board_complaint_url FROM organisations WHERE id = $1', [orgId]))!
  await tx.rows('UPDATE requests SET status = $3, response_enc = $4, closed_at = now() WHERE org_id = $1 AND id = $2', [orgId, id, outcome, encrypt(response, orgId)])
  await audit(tx, orgId, actor, `request.${outcome}`, `request:${id}`, { ref: r.ref, kind: r.kind, late: new Date(r.due_at) < new Date() })
  if (outcome === 'resolved' && r.kind === 'correction' && fix?.name) {
    await tx.rows('UPDATE principals SET name_enc = $3 WHERE org_id = $1 AND id = $2', [orgId, row.id, encrypt(fix.name, orgId)])
    await audit(tx, orgId, actor, 'principal.corrected', `principal:${row.id}`, { field: 'name' })
    await emitWebhook(tx, orgId, 'principal.corrected', { principal_id: row.id, external_ref: row.external_ref, fields: ['name'] })
  }
  const address = addressOf(orgId, row)
  if (address) {
    const board = org.board_complaint_url ? `\n\nIf you are not satisfied, you can raise a grievance with us and then complain to the Data Protection Board of India: ${org.board_complaint_url}` : ''
    await queueMessage(tx, orgId, null, 'request_closed', { ...address, subject: `${org.name}: answer to ${r.ref}`,
      text: `Your request ${r.ref} is ${outcome}.\n\n${response}${board}\n\nSee it here: ${APP_URL}/p/${org.slug}` })
  }
  if (outcome === 'resolved' && r.kind === 'erasure') await erasePrincipal(tx, orgId, row.id, actor, 'erasure_request')
}

/** Section 11: a summary of the data, what is done with it, and everyone it was shared with. */
export async function accessSummary(tx: Tx, orgId: string, principalId: string) {
  const row = await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2 AND erased_at IS NULL', [orgId, principalId])
  if (!row) throw new UserError('Person not found.', 404)
  const p = reveal(orgId, row)
  const consents = await currentConsents(tx, orgId, principalId)
  const purposes = await tx.rows(`SELECT p.*, (SELECT coalesce(jsonb_agg(jsonb_build_object('name', v.name, 'service', v.service, 'type', v.recipient_type, 'country', v.country)), '[]')
    FROM processors v WHERE v.org_id = p.org_id AND v.id = ANY(p.processor_ids)) AS recipients FROM purposes p WHERE p.org_id = $1`, [orgId])
  const state = new Map(consents.map(c => [c.purpose_code, c]))
  return {
    generated_at: new Date().toISOString(),
    person: { name: p.name, contact: p.contact, category: row.category, date_of_birth: open(row.birth_enc, orgId), guardian: p.guardian, nominee: p.nominee, language: row.language, recorded_since: row.created_at },
    processing: purposes.filter(x => x.legal_basis === 'legitimate_use' || state.has(x.code)).map(x => ({
      purpose: x.name, description: x.description, data: x.data_items, basis: x.legal_basis === 'consent' ? 'Your consent' : `Legitimate use, section ${x.legitimate_use_clause}`,
      status: state.get(x.code)?.action ?? 'in use', since: state.get(x.code)?.created_at ?? null, shared_with: x.recipients })),
    requests: (await tx.rows('SELECT ref, kind, status, created_at, due_at, closed_at FROM requests WHERE org_id = $1 AND principal_id = $2 ORDER BY created_at', [orgId, principalId])),
  }
}
export type AccessSummary = Awaited<ReturnType<typeof accessSummary>>
export type RequestRow = Row
