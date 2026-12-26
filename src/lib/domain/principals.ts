import 'server-only'
import { audit, type Actor, type Row, type Tx } from '../db'
import { encrypt, keyedHash, open } from '../crypto'
import type { Contact } from '../contact'
import { PLANS, type Plan } from '../config'
import { UserError } from '../errors'
import { emitWebhook } from './webhooks'
import { withdrawConsent } from './consent'
import { queueMessage } from '../messages'

export const contactHash = (orgId: string, c: Contact) => keyedHash('contact', orgId, c.value)

export const findByContact = (tx: Tx, orgId: string, c: Contact) =>
  tx.one('SELECT * FROM principals WHERE org_id = $1 AND contact_hash = $2', [orgId, contactHash(orgId, c)])

export interface Person { id: string; name: string | null; contact: string | null; guardian: { name: string; contact: string; relationship: string } | null; nominee: { name: string; contact: string; relationship: string } | null }
export function reveal(orgId: string, p: Row): Person & Row {
  return { ...p, id: p.id, name: open(p.name_enc, orgId), contact: open(p.contact_enc, orgId),
    guardian: p.guardian_enc && JSON.parse(open(p.guardian_enc, orgId)!), nominee: p.nominee_enc && JSON.parse(open(p.nominee_enc, orgId)!) }
}

/** Plan limits stop new people being added. They never block withdrawals, rights or grievances. */
export async function assertCanAdd(tx: Tx, orgId: string, count = 1) {
  const o = (await tx.one(`SELECT plan, plan_expires_at + interval '7 days' < now() AS over FROM organisations WHERE id = $1`, [orgId]))!
  if (o.over) throw new UserError('This organisation cannot collect new consent right now.', 402)
  await tx.rows('SELECT pg_advisory_xact_lock(hashtextextended($1, 7))', [orgId])
  const n = (await tx.one('SELECT count(*) AS n FROM principals WHERE org_id = $1 AND erased_at IS NULL', [orgId]))!.n
  if (n + count > PLANS[o.plan as Plan].people) throw new UserError('This organisation has reached the limit of its plan.', 402)
}

export async function createPrincipal(tx: Tx, orgId: string, p: { name: string; contact: Contact; verified: boolean; language: string; externalRef?: string }) {
  await assertCanAdd(tx, orgId)
  return (await tx.one(`INSERT INTO principals (org_id, name_enc, contact_enc, contact_hash, contact_kind, contact_verified_at, language, external_ref)
    VALUES ($1,$2,$3,$4,$5, CASE WHEN $6 THEN now() END, $7, $8) RETURNING *`,
  [orgId, encrypt(p.name, orgId), encrypt(p.contact.value, orgId), contactHash(orgId, p.contact), p.contact.kind, p.verified, p.language, p.externalRef ?? null]))!
}

/** A child, or a person with a lawful guardian, is reached and managed through the guardian (section 9). */
export async function createDependent(tx: Tx, orgId: string, p: { name: string; category: 'child' | 'disability'; guardian: { name: string; relationship: string; contact: Contact }; language: string; externalRef?: string }) {
  await assertCanAdd(tx, orgId)
  const g = p.guardian
  return (await tx.one(`INSERT INTO principals (org_id, name_enc, category, guardian_enc, guardian_contact_hash, guardian_status, language, external_ref, contact_verified_at)
    VALUES ($1,$2,$3,$4,$5,'pending',$6,$7,now()) RETURNING *`,
  [orgId, encrypt(p.name, orgId), p.category, encrypt(JSON.stringify({ name: g.name, relationship: g.relationship, contact: g.contact.value, kind: g.contact.kind }), orgId), contactHash(orgId, g.contact), p.language, p.externalRef ?? null]))!
}
/** Where messages about this person go: to them, or to their guardian. */
export function addressOf(orgId: string, row: Row): { channel: 'email' | 'mobile'; to: string } | null {
  if (row.contact_enc) return { channel: row.contact_kind, to: open(row.contact_enc, orgId)! }
  if (!row.guardian_enc) return null
  const g = JSON.parse(open(row.guardian_enc, orgId)!)
  return { channel: g.kind, to: g.contact }
}

/** Any contact from the person cancels a scheduled erasure for inactivity (s.8(8), 8(11)). */
export const touch = (tx: Tx, orgId: string, id: string) =>
  tx.rows('UPDATE principals SET last_activity_at = now(), erasure_notice_at = NULL, erasure_due_at = NULL WHERE org_id = $1 AND id = $2 AND erased_at IS NULL', [orgId, id])

/** Asks every vendor who received data for these purposes to act, and tracks their confirmation. */
export async function tellProcessors(tx: Tx, orgId: string, principalId: string, kind: 'stop_processing' | 'erase', codes: string[]) {
  const row = (await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2', [orgId, principalId]))!
  const who = [row.external_ref, open(row.name_enc, orgId), addressOf(orgId, row)?.to].filter(Boolean).join(', ')
  await tx.rows(`INSERT INTO processor_tasks (org_id, processor_id, principal_id, kind, purpose_code, who_enc)
    SELECT DISTINCT p.org_id, pr.id, $2::uuid, $3::text, CASE WHEN $3::text = 'erase' THEN NULL ELSE p.code END, $5::text
    FROM purposes p JOIN processors pr ON pr.org_id = p.org_id AND pr.id = ANY(p.processor_ids)
    WHERE p.org_id = $1 AND p.code = ANY($4)`, [orgId, principalId, kind, codes, encrypt(who, orgId)])
}

export async function erasePrincipal(tx: Tx, orgId: string, id: string, actor: Actor, reason: string) {
  const row = await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2 FOR UPDATE', [orgId, id])
  if (!row || row.erased_at) throw new UserError('This record is already erased.')
  if (row.legal_hold_reason) throw new UserError('This record is on legal hold. Remove the hold first.')
  const address = addressOf(orgId, row)
  await withdrawConsent(tx, orgId, id, 'all', { actor: 'system', source: 'system', identityMethod: reason })
  const used = await tx.rows(`SELECT purpose_code AS code FROM consent_events WHERE org_id = $1 AND principal_id = $2 AND action = 'granted'
    UNION SELECT code FROM purposes WHERE org_id = $1 AND legal_basis = 'legitimate_use'`, [orgId, id])
  await tellProcessors(tx, orgId, id, 'erase', used.map(u => u.code))
  await emitWebhook(tx, orgId, 'principal.erase', { principal_id: id, external_ref: row.external_ref, reason })
  await tx.rows('UPDATE requests SET details_enc = NULL, response_enc = NULL WHERE org_id = $1 AND principal_id = $2', [orgId, id])
  await tx.rows('UPDATE messages SET payload_enc = NULL, sent_at = coalesce(sent_at, now()) WHERE org_id = $1 AND principal_id = $2', [orgId, id])
  await tx.rows('DELETE FROM principal_sessions WHERE org_id = $1 AND contact_hash = $2', [orgId, row.contact_hash])
  await tx.rows('DELETE FROM principal_otps WHERE org_id = $1 AND contact_hash = $2', [orgId, row.contact_hash])
  await tx.rows(`UPDATE principals SET name_enc = NULL, contact_enc = NULL, contact_hash = NULL, contact_kind = NULL, guardian_enc = NULL,
    guardian_contact_hash = NULL, guardian_reference = NULL, nominee_enc = NULL, external_ref = NULL, erasure_due_at = NULL, erased_at = now()
    WHERE org_id = $1 AND id = $2`, [orgId, id])
  await audit(tx, orgId, actor, 'principal.erased', `principal:${id}`, { reason })
  if (address && row.contact_verified_at) {
    const org = (await tx.one('SELECT name FROM organisations WHERE id = $1', [orgId]))!
    await queueMessage(tx, orgId, null, 'erasure_done', { ...address, subject: `${org.name}: your personal data was erased`,
      text: `${org.name} has erased your name and contact details from its consent records and told its other systems and vendors to erase your data too, except anything a law requires them to keep.` })
  }
}
