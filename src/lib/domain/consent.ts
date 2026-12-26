import 'server-only'
import { randomUUID } from 'node:crypto'
import type { Row, Tx } from '../db'
import { UserError } from '../errors'
import { emitWebhook } from './webhooks'
import { tellProcessors, touch } from './principals'
import type { NoticeContent } from './notice'

export interface How { actor: 'principal' | 'guardian' | 'business' | 'system'; source: 'portal' | 'api' | 'staff' | 'system'; identityMethod: string }

const add = (tx: Tx, orgId: string, id: string, receipt: string, code: string, action: string, notice: string, lang: string, h: How) =>
  tx.rows(`INSERT INTO consent_events (org_id, principal_id, receipt_id, purpose_code, action, notice_version_id, language, source, identity_method, actor)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [orgId, id, receipt, code, action, notice, lang, h.source, h.identityMethod, h.actor])

const lockPerson = async (tx: Tx, orgId: string, id: string) => {
  const p = await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2 AND erased_at IS NULL FOR UPDATE', [orgId, id])
  if (!p) throw new UserError('Person not found.', 404)
  return p
}
export const currentConsents = (tx: Tx, orgId: string, id: string) =>
  tx.rows('SELECT * FROM current_consents WHERE org_id = $1 AND principal_id = $2 ORDER BY purpose_code', [orgId, id])

/**
 * Records a person's choices against the notice they were shown.
 * Only the purposes named in `choices` change. Returns null if nothing changed.
 */
export async function recordConsent(tx: Tx, orgId: string, id: string, notice: Row, language: string, choices: Record<string, boolean>, how: How) {
  const person = await lockPerson(tx, orgId, id)
  const content = notice.content as NoticeContent
  if (!content.languages.includes(language)) throw new UserError('The notice is not published in that language.')
  const before = new Map((await currentConsents(tx, orgId, id)).map(c => [c.purpose_code, c]))
  const receipt = randomUUID()
  const changed: Record<string, string> = {}, stopped: string[] = []
  for (const [code, yes] of Object.entries(choices)) {
    const purpose = content.purposes.find(p => p.code === code && p.legal_basis === 'consent')
    if (!purpose) throw new UserError(`"${code}" is not a consent purpose in this notice.`)
    if (yes && purpose.tracking_or_ads && person.category === 'child')
      throw new UserError('Tracking and targeted advertising are not allowed for children (section 9(3)).')
    const last = before.get(code)
    const action = yes ? (last?.action === 'granted' && last.notice_version_id === notice.id ? null : 'granted')
      : last?.action === 'granted' ? 'withdrawn' : last ? null : 'declined'
    if (!action) continue
    await add(tx, orgId, id, receipt, code, action, notice.id, language, how)
    changed[code] = action
    if (action === 'withdrawn') stopped.push(code)
  }
  if (how.actor !== 'business') await touch(tx, orgId, id)
  if (!Object.keys(changed).length) return null
  await afterChange(tx, orgId, person, receipt, changed, stopped)
  return receipt
}

/** Works from what was granted, so it still works if the notice or purpose was later changed or removed. */
export async function withdrawConsent(tx: Tx, orgId: string, id: string, codes: string[] | 'all', how: How) {
  const person = await lockPerson(tx, orgId, id)
  const active = (await currentConsents(tx, orgId, id)).filter(c => c.action === 'granted' && (codes === 'all' || codes.includes(c.purpose_code)))
  if (how.actor === 'principal' || how.actor === 'guardian') await touch(tx, orgId, id)
  if (!active.length) return null
  const receipt = randomUUID()
  for (const c of active) await add(tx, orgId, id, receipt, c.purpose_code, 'withdrawn', c.notice_version_id, c.language, how)
  const stopped = active.map(c => c.purpose_code)
  await afterChange(tx, orgId, person, receipt, Object.fromEntries(stopped.map(c => [c, 'withdrawn'])), stopped)
  return receipt
}

async function afterChange(tx: Tx, orgId: string, person: Row, receipt: string, changes: Record<string, string>, stopped: string[]) {
  if (stopped.length) await tellProcessors(tx, orgId, person.id, 'stop_processing', stopped)
  await emitWebhook(tx, orgId, 'consent.updated', { principal_id: person.id, external_ref: person.external_ref, receipt_id: receipt, changes,
    guardian_status: person.guardian_status })
}

/** The answer a business needs before it uses someone's data. */
export async function mayProcess(tx: Tx, orgId: string, person: Row | undefined, code: string) {
  if (!person || person.erased_at) return { allowed: false, reason: 'no_record' }
  const purpose = await tx.one('SELECT * FROM purposes WHERE org_id = $1 AND code = $2', [orgId, code])
  if (!purpose || !purpose.active) return { allowed: false, reason: 'unknown_purpose' }
  if (purpose.tracking_or_ads && person.category === 'child') return { allowed: false, reason: 'not_allowed_for_children' }
  if (!['not_required', 'verified'].includes(person.guardian_status)) return { allowed: false, reason: 'guardian_not_verified' }
  if (purpose.legal_basis === 'legitimate_use') return { allowed: true, reason: 'legitimate_use', clause: purpose.legitimate_use_clause }
  const last = (await currentConsents(tx, orgId, person.id)).find(c => c.purpose_code === code)
  if (last?.action !== 'granted') return { allowed: false, reason: last ? `consent_${last.action}` : 'no_consent' }
  return { allowed: true, reason: 'consent', receipt_id: last.receipt_id, granted_at: last.created_at }
}
