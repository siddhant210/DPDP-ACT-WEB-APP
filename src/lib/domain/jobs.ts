import 'server-only'
import { audit, control, withOrg } from '../db'
import { decrypt } from '../crypto'
import { deliver, queueMessage } from '../messages'
import { APP_URL } from '../config'
import { postWebhook } from './webhooks'
import { addressOf, erasePrincipal } from './principals'
import { tellVendors } from './vendors'
import { ageOf } from '../age'

const SYSTEM = { type: 'system', id: 'worker' } as const
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200)

// Each job is claimed first (its next attempt moves forward), so two workers never send the same one at once.
export async function sendMessages(orgId: string) {
  const jobs = await withOrg(orgId, tx => tx.rows(`UPDATE messages SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => 5 * power(3, attempts)::int)
    WHERE id IN (SELECT id FROM messages WHERE org_id = $1 AND sent_at IS NULL AND attempts < 6 AND next_attempt_at <= now() ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING *`, [orgId]))
  for (const m of jobs) {
    try {
      await deliver(JSON.parse(decrypt(m.payload_enc, orgId)))
      await withOrg(orgId, tx => tx.rows('UPDATE messages SET sent_at = now(), payload_enc = NULL, last_error = NULL WHERE org_id = $1 AND id = $2', [orgId, m.id]))
    } catch (e) { await withOrg(orgId, tx => tx.rows('UPDATE messages SET last_error = $3 WHERE org_id = $1 AND id = $2', [orgId, m.id, reason(e)])) }
  }
  return jobs.length
}

export async function sendWebhooks(orgId: string, post = postWebhook) {
  const jobs = await withOrg(orgId, tx => tx.rows(`UPDATE webhook_deliveries d SET attempts = d.attempts + 1, next_attempt_at = now() + make_interval(mins => power(4, d.attempts)::int)
    FROM webhooks w WHERE w.id = d.webhook_id AND w.active AND d.id IN (SELECT id FROM webhook_deliveries WHERE org_id = $1 AND delivered_at IS NULL AND attempts < 8 AND next_attempt_at <= now()
      ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING d.*, w.url, w.secret_enc`, [orgId]))
  await Promise.all(jobs.map(async j => {
    try {
      await post(j.url, decrypt(j.secret_enc, orgId), j.id, j.event, j.payload)
      await withOrg(orgId, tx => tx.rows('UPDATE webhook_deliveries SET delivered_at = now(), last_error = NULL WHERE org_id = $1 AND id = $2', [orgId, j.id]))
    } catch (e) { await withOrg(orgId, tx => tx.rows('UPDATE webhook_deliveries SET last_error = $3 WHERE org_id = $1 AND id = $2', [orgId, j.id, reason(e)])) }
  }))
  return jobs.length
}

/**
 * Section 8(7)-(8). A record is due when every granted purpose has passed its retention period, or when nothing is granted
 * any more and the shortest wait (30 days) has passed. The person is warned 48 hours before; any contact cancels it.
 */
export async function runRetention(orgId: string) {
  await withOrg(orgId, async tx => {
    const org = (await tx.one('SELECT name, slug FROM organisations WHERE id = $1', [orgId]))!
    const due = await tx.rows(`SELECT p.* FROM principals p WHERE p.org_id = $1 AND p.erased_at IS NULL AND p.legal_hold_reason IS NULL AND p.erasure_due_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.org_id = p.org_id AND r.principal_id = p.id AND r.closed_at IS NULL)
      AND p.last_activity_at + make_interval(days => coalesce((SELECT max(x.retention_days) FROM purposes x WHERE x.org_id = p.org_id AND (
        (x.legal_basis = 'legitimate_use' AND x.active) OR EXISTS (SELECT 1 FROM current_consents c WHERE c.org_id = p.org_id AND c.principal_id = p.id AND c.purpose_code = x.code AND c.action = 'granted'))), 30)) < now()
      LIMIT 200 FOR UPDATE SKIP LOCKED`, [orgId])
    for (const row of due) {
      await tx.rows(`UPDATE principals SET erasure_notice_at = now(), erasure_due_at = now() + interval '49 hours' WHERE org_id = $1 AND id = $2`, [orgId, row.id])
      const address = addressOf(orgId, row)
      if (address) await queueMessage(tx, orgId, row.id, 'erasure_warning', { ...address, subject: `${org.name}: your data will be erased in 48 hours`,
        text: `${org.name} has not heard from you for a long time, so your personal data will be erased after 48 hours. To keep it, sign in here: ${APP_URL}/p/${org.slug}` })
      await audit(tx, orgId, SYSTEM, 'retention.warning_queued', `principal:${row.id}`)
    }
  })
  const ready = await withOrg(orgId, tx => tx.rows(`SELECT p.id FROM principals p JOIN organisations o ON o.id = p.org_id
    WHERE p.org_id = $1 AND o.auto_erase AND p.erased_at IS NULL AND p.legal_hold_reason IS NULL AND p.erasure_due_at < now()
      AND EXISTS (SELECT 1 FROM messages m WHERE m.org_id = p.org_id AND m.principal_id = p.id AND m.kind = 'erasure_warning' AND m.created_at >= p.erasure_notice_at AND m.sent_at < now() - interval '48 hours')
    LIMIT 200`, [orgId]))
  // Re-check inside the transaction: the person may have signed in since.
  for (const { id } of ready) await withOrg(orgId, async tx => {
    if (await tx.one('SELECT 1 FROM principals WHERE org_id = $1 AND id = $2 AND erasure_due_at < now() AND legal_hold_reason IS NULL AND erased_at IS NULL FOR UPDATE', [orgId, id]))
      await erasePrincipal(tx, orgId, id, SYSTEM, 'retention_expired')
  })
}

/** A guardian's consent should not simply continue for an adult. The business and the guardian are told once. */
export async function noticeAdults(orgId: string) {
  await withOrg(orgId, async tx => {
    const org = (await tx.one('SELECT name, slug FROM organisations WHERE id = $1', [orgId]))!
    const kids = await tx.rows(`SELECT * FROM principals WHERE org_id = $1 AND category = 'child' AND erased_at IS NULL AND birth_enc IS NOT NULL AND adult_notice_at IS NULL FOR UPDATE SKIP LOCKED`, [orgId])
    for (const row of kids) {
      if (ageOf(decrypt(row.birth_enc, orgId)) < 18) continue
      await tx.rows('UPDATE principals SET adult_notice_at = now() WHERE org_id = $1 AND id = $2', [orgId, row.id])
      const address = addressOf(orgId, row)
      if (address) await queueMessage(tx, orgId, row.id, 'turned_18', { ...address, subject: `${org.name}: consent is now needed from the person`,
        text: `A person whose data you manage with ${org.name} is now 18. Please ask them to give or refuse consent with their own email or mobile: ${APP_URL}/p/${org.slug}\n\nAfter that you can withdraw the consent you gave for them on the same page.` })
      await audit(tx, orgId, SYSTEM, 'principal.turned_18', `principal:${row.id}`)
    }
  })
}

export async function dailyDigest(orgId: string) {
  await withOrg(orgId, async tx => {
    const o = (await tx.one('SELECT name, contact_email FROM organisations WHERE id = $1', [orgId]))!
    if (!o.contact_email) return
    const c = (await tx.one(`SELECT (SELECT count(*) FROM requests WHERE org_id = $1 AND closed_at IS NULL AND due_at < now()) AS late,
      (SELECT count(*) FROM requests WHERE org_id = $1 AND closed_at IS NULL AND due_at BETWEEN now() AND now() + interval '5 days') AS soon,
      (SELECT count(*) FROM breaches WHERE org_id = $1 AND closed_at IS NULL AND (board_detailed_at IS NULL OR principals_notified_at IS NULL)) AS breaches,
      (SELECT count(*) FROM principals WHERE org_id = $1 AND guardian_status = 'pending' AND erased_at IS NULL) AS guardians,
      (SELECT count(*) FROM processors WHERE org_id = $1 AND active AND contract_expires_on < current_date + 30) AS contracts,
      (SELECT count(*) FROM processor_tasks WHERE org_id = $1 AND confirmed_at IS NULL AND created_at < now() - interval '7 days') AS vendors,
      (SELECT count(*) FROM principals WHERE org_id = $1 AND adult_notice_at IS NOT NULL AND erased_at IS NULL) AS adults`, [orgId]))!
    const lines = [[c.late, 'request(s) are overdue'], [c.soon, 'request(s) are due within 5 days'], [c.breaches, 'breach(es) still need a report or notices'], [c.guardians, 'guardian check(s) are waiting'],
      [c.contracts, 'vendor contract(s) have expired or expire within 30 days'], [c.vendors, 'vendor confirmation(s) are more than 7 days old'], [c.adults, 'child record(s) are now 18: get their own consent, then erase the old record']].filter(([n]) => n > 0).map(([n, s]) => `- ${n} ${s}`)
    if (lines.length) await queueMessage(tx, orgId, null, 'digest', { channel: 'email', to: o.contact_email, subject: `${o.name}: privacy work waiting`, text: `${lines.join('\n')}\n\n${APP_URL}/app` })
  })
}

export async function cleanUp(orgId: string) {
  await withOrg(orgId, async tx => {
    await tx.rows(`DELETE FROM principal_otps WHERE org_id = $1 AND created_at < now() - interval '2 days'`, [orgId])
    await tx.rows('DELETE FROM principal_sessions WHERE org_id = $1 AND expires_at < now()', [orgId])
    await tx.rows(`DELETE FROM webhook_deliveries WHERE org_id = $1 AND created_at < now() - interval '90 days'`, [orgId])
  })
}

export async function tick() {
  const orgs = await control.rows('SELECT id FROM organisations WHERE suspended_at IS NULL')
  for (const { id } of orgs) {
    for (const job of [tellVendors, sendMessages, sendWebhooks]) try { await job(id) } catch (e) { console.error('job failed', job.name, id, reason(e)) }
    const day = new Date().toISOString().slice(0, 10)
    // Claim the daily run once across all workers.
    const claim = (n: string, hours: number) => control.one(`INSERT INTO rate_limits (key, count, resets_at) VALUES ($1, 1, now() + make_interval(hours => $2))
      ON CONFLICT (key) DO UPDATE SET resets_at = excluded.resets_at WHERE rate_limits.resets_at < now() RETURNING key`, [`job:${n}:${id}`, hours])
    try { if (await claim('hourly', 1)) await runRetention(id) } catch (e) { console.error('retention failed', id, reason(e)) }
    try { if (await claim(`digest:${day}`, 48)) { await noticeAdults(id); await dailyDigest(id); await cleanUp(id) } } catch (e) { console.error('digest failed', id, reason(e)) }
  }
  await control.rows(`DELETE FROM rate_limits WHERE resets_at < now() - interval '1 day'`)
  await control.rows('DELETE FROM sessions WHERE expires_at < now()')
}
