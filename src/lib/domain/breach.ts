import 'server-only'
import { audit, type Actor, type Row, type Tx } from '../db'
import { UserError } from '../errors'
import { queueMessage } from '../messages'
import { addressOf } from './principals'

const t = (d: Date | string | null) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long', timeStyle: 'short' }) + ' IST' : 'Not yet known')
const or = (s: string) => s.trim() || 'Not yet known'
export const boardDeadline = (b: Row) => new Date(new Date(b.aware_at).getTime() + 72 * 3600_000)

export function boardReport(b: Row, o: Row, detailed: boolean) {
  const head = [`${detailed ? 'DETAILED REPORT' : 'INITIAL INTIMATION'} OF PERSONAL DATA BREACH`, 'To: The Data Protection Board of India', 'Under section 8(6) of the Digital Personal Data Protection Act, 2023', '',
    `Data Fiduciary: ${o.legal_name}`, `Address: ${o.address}`, `Contact: ${o.contact_name}, ${o.contact_email}, ${o.contact_phone}`, `Our reference: ${b.ref}`, '',
    `Nature: ${or(b.nature)}`, `Extent: ${or(b.extent)}`, `When it happened: ${t(b.occurred_at)}`, `When we became aware: ${t(b.aware_at)}`, `Where: ${or(b.location)}`, `Likely impact: ${or(b.impact)}`]
  return (detailed ? [...head, '', `Events, circumstances and reasons: ${or(b.cause)}`, `Measures taken or proposed to reduce risk: ${or(b.mitigation)}`,
    `Findings about who caused it, and steps to prevent it happening again: ${or(b.prevention)}`, `Notice given to affected people: ${b.principals_notified_at ? `${b.principals_notified_count} people on ${t(b.principals_notified_at)}` : 'Not yet given'}`] : head).join('\n')
}
export const personNotice = (b: Row, o: Row) => [`${o.name} is writing to tell you about a personal data breach that may affect you.`, '',
  `What happened: ${b.nature}`, `Extent: ${b.extent}`, `When: ${t(b.occurred_at)}`, `What it may mean for you: ${b.impact}`, `What we are doing: ${b.mitigation}`, `What you can do: ${b.safety_steps}`, '',
  `Questions: ${o.contact_name}, ${o.contact_email} ${o.contact_phone}`, `Reference: ${b.ref}`].join('\n')

/** Queues one notice per affected person. `purpose` limits it to people whose data was used for that purpose. */
export async function notifyPeople(tx: Tx, orgId: string, id: string, purpose: string | null, actor: Actor) {
  const b = await tx.one('SELECT * FROM breaches WHERE org_id = $1 AND id = $2 FOR UPDATE', [orgId, id])
  if (!b) throw new UserError('Breach not found.', 404)
  if (b.principals_notified_at) throw new UserError('People were already told about this breach.')
  const missing = (['nature', 'extent', 'impact', 'mitigation', 'safety_steps'] as const).filter(k => !b[k].trim())
  if (missing.length) throw new UserError(`First fill in: ${missing.join(', ').replace('safety_steps', 'what people can do')}.`)
  const o = (await tx.one('SELECT * FROM organisations WHERE id = $1', [orgId]))!
  const people = await tx.rows(`SELECT * FROM principals p WHERE org_id = $1 AND coalesce(contact_enc, guardian_enc) IS NOT NULL AND ($2::text IS NULL OR EXISTS (
    SELECT 1 FROM consent_events c WHERE c.org_id = p.org_id AND c.principal_id = p.id AND c.purpose_code = $2 AND c.action = 'granted'))`, [orgId, purpose])
  if (!people.length) throw new UserError('No reachable people match.')
  const text = personNotice(b, o)
  for (const p of people) await queueMessage(tx, orgId, p.id, 'breach', { ...addressOf(orgId, p)!, subject: `Important: personal data breach at ${o.name}`, text })
  await tx.rows('UPDATE breaches SET principals_notified_at = now(), principals_notified_count = $3 WHERE org_id = $1 AND id = $2', [orgId, id, people.length])
  await audit(tx, orgId, actor, 'breach.people_notified', `breach:${id}`, { ref: b.ref, count: people.length, purpose })
  return people.length
}
