import 'server-only'
import { randomUUID } from 'node:crypto'
import { audit, withOrg, type Actor, type Tx } from '../db'
import { decrypt, keyedHash, safeEqual } from '../crypto'
import { APP_URL } from '../config'
import { UserError } from '../errors'
import { queueMessage } from '../messages'
import { postWebhook } from './webhooks'

export interface Who { reference: string | null; name: string | null; contact: string | null }
export const whoOf = (enc: string, orgId: string): Who => JSON.parse(decrypt(enc, orgId))
export const whoText = (w: Who) => [w.reference, w.name, w.contact].filter(Boolean).join(', ')

const LINK_DAYS = 14
const linkMac = (org: string, vendor: string, nonce: string, exp: number) => keyedHash('vendor-link', org, vendor, nonce, String(exp))
export const vendorLink = (org: string, v: { id: string; link_nonce: string }, exp = Math.floor(Date.now() / 1000) + LINK_DAYS * 86400) =>
  `${APP_URL}/v/${org}/${v.id}/${exp}/${linkMac(org, v.id, v.link_nonce, exp)}`
/** Returns the vendor only if the link is genuine, has not expired and was not cancelled. */
export async function vendorFromLink(tx: Tx, org: string, vendor: string, exp: number, mac: string) {
  if (!Number.isSafeInteger(exp) || exp < Date.now() / 1000) return
  const v = await tx.one('SELECT * FROM processors WHERE org_id = $1 AND id = $2', [org, vendor])
  return v && v.notify === 'email' && safeEqual(linkMac(org, vendor, v.link_nonce, exp), mac) ? v : undefined
}
export const taskMac = (org: string, task: string) => keyedHash('vendor-task', org, task)

/** The person's name and contact are deleted from the task as soon as it is confirmed. */
export async function confirmTasks(tx: Tx, org: string, vendor: string, ids: string[], actor: Actor, via: 'staff' | 'link' | 'system') {
  const r = await tx.rows(`UPDATE processor_tasks SET confirmed_at = now(), confirmed_by = $4, confirmed_via = $5, who_enc = NULL
    WHERE org_id = $1 AND processor_id = $2 AND id = ANY($3) AND confirmed_at IS NULL RETURNING id`, [org, vendor, ids, actor.type === 'staff' ? actor.id : null, via])
  if (r.length) await audit(tx, org, actor, 'vendor.confirmed', `vendor:${vendor}`, { via, tasks: r.map(x => x.id) })
  return r.length
}
export async function confirmBySystem(org: string, task: string, mac: string) {
  if (!safeEqual(taskMac(org, task), mac)) throw new UserError('Not found.', 404)
  await withOrg(org, async tx => {
    const t = await tx.one('SELECT processor_id FROM processor_tasks WHERE org_id = $1 AND id = $2', [org, task])
    if (!t) throw new UserError('Not found.', 404)
    await confirmTasks(tx, org, t.processor_id, [task], { type: 'system', id: `vendor:${t.processor_id}` }, 'system')
  })
}

/** Tells vendors about open tasks. Receiving a message is not the same as finishing the work, so only a confirmation closes a task. */
export async function tellVendors(orgId: string, post = postWebhook) {
  const jobs = await withOrg(orgId, tx => tx.rows(`UPDATE processor_tasks t SET attempts = t.attempts + 1, next_attempt_at = now() + make_interval(mins => power(4, t.attempts)::int)
    FROM processors p, organisations o WHERE p.org_id = t.org_id AND p.id = t.processor_id AND o.id = t.org_id AND t.id IN (SELECT x.id FROM processor_tasks x JOIN processors y ON y.org_id = x.org_id AND y.id = x.processor_id
      WHERE x.org_id = $1 AND y.notify = 'webhook' AND x.confirmed_at IS NULL AND x.sent_at IS NULL AND x.attempts < 8 AND x.next_attempt_at <= now() ORDER BY x.created_at LIMIT 50 FOR UPDATE OF x SKIP LOCKED)
    RETURNING t.*, p.hook_url, p.hook_secret_enc, o.name AS org_name`, [orgId]))
  await Promise.all(jobs.map(async j => {
    try {
      await post(j.hook_url, decrypt(j.hook_secret_enc, orgId), j.id, `vendor.${j.kind}`, {
        organisation: j.org_name, person: whoOf(j.who_enc, orgId), purpose: j.purpose_code, confirm_url: `${APP_URL}/api/vendor/${orgId}/${j.id}/${taskMac(orgId, j.id)}` })
      await withOrg(orgId, tx => tx.rows('UPDATE processor_tasks SET sent_at = now(), last_error = NULL WHERE org_id = $1 AND id = $2', [orgId, j.id]))
    } catch (e) { await withOrg(orgId, tx => tx.rows('UPDATE processor_tasks SET last_error = $3 WHERE org_id = $1 AND id = $2', [orgId, j.id, (e instanceof Error ? e.message : String(e)).slice(0, 200)])) }
  }))
  // One email covers all open tasks: at most one an hour, and a reminder after 7 days, up to 4 times.
  await withOrg(orgId, async tx => {
    const due = `(t.sent_at IS NULL OR (t.sent_at < now() - interval '7 days' AND t.attempts < 4))`
    const vendors = await tx.rows(`UPDATE processors p SET last_notified_at = now() WHERE p.org_id = $1 AND p.notify = 'email' AND (p.last_notified_at IS NULL OR p.last_notified_at < now() - interval '1 hour')
      AND EXISTS (SELECT 1 FROM processor_tasks t WHERE t.org_id = p.org_id AND t.processor_id = p.id AND t.confirmed_at IS NULL AND ${due}) RETURNING *`, [orgId])
    if (!vendors.length) return
    const org = (await tx.one('SELECT name, contact_email FROM organisations WHERE id = $1', [orgId]))!
    for (const v of vendors) {
      await tx.rows(`UPDATE processor_tasks t SET sent_at = now(), attempts = attempts + 1 WHERE t.org_id = $1 AND t.processor_id = $2 AND t.confirmed_at IS NULL AND ${due}`, [orgId, v.id])
      const n = (await tx.one('SELECT count(*) AS n FROM processor_tasks WHERE org_id = $1 AND processor_id = $2 AND confirmed_at IS NULL', [orgId, v.id]))!.n
      await queueMessage(tx, orgId, null, 'vendor_tasks', { channel: 'email', to: v.contact_email, subject: `${org.name}: ${n} personal data task(s) for ${v.name}`,
        text: `${org.name} asks you, as its vendor, to stop using or erase personal data of some people. This is required under the Digital Personal Data Protection Act, 2023.\n\nSee the list and confirm when it is done:\n${vendorLink(orgId, v as unknown as { id: string; link_nonce: string })}\n\nThe link works for ${LINK_DAYS} days. It shows personal data, so do not forward it. Questions: ${org.contact_email}` })
    }
  })
  return jobs.length
}
export const newNonce = () => randomUUID()
