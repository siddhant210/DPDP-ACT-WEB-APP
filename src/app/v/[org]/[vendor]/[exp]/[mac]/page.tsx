import { z } from 'zod'
import { control, withOrg } from '@/lib/db'
import { clientIp, rateLimit } from '@/lib/http'
import { vendorFromLink, whoOf, whoText } from '@/lib/domain/vendors'
import { Form } from '@/components/form'
import { Table, day } from '@/components/ui'
import { confirmFromLink } from './actions'
export const metadata = { title: 'Vendor tasks', robots: { index: false, follow: false } }
/** Opened by a vendor from an email. The link is the key, so it is short-lived and can be cancelled. */
export default async function P({ params }: { params: Promise<{ org: string; vendor: string; exp: string; mac: string }> }) {
  const p = await params, ok = z.uuid().safeParse(p.org).success && z.uuid().safeParse(p.vendor).success
  await rateLimit('vendor-page', await clientIp(), 300, 3600)
  const org = ok ? await control.one('SELECT name, contact_email FROM organisations WHERE id = $1 AND suspended_at IS NULL', [p.org]) : undefined
  const d = org && await withOrg(p.org, async tx => {
    const v = await vendorFromLink(tx, p.org, p.vendor, Number(p.exp), p.mac)
    return v && { v, tasks: await tx.rows(`SELECT t.*, x.name AS purpose FROM processor_tasks t LEFT JOIN purposes x ON x.org_id = t.org_id AND x.code = t.purpose_code WHERE t.org_id = $1 AND t.processor_id = $2 AND t.confirmed_at IS NULL ORDER BY t.created_at LIMIT 500`, [p.org, p.vendor]) }
  })
  if (!d) return <main className="wrap narrow"><div className="card"><h1>This link does not work</h1><p>It may have expired. Use the newest email, or ask the business that sent it.</p></div></main>
  return <main className="wrap" style={{ maxWidth: 760 }}><h1>{org.name}</h1><p>Tasks for <b>{d.v.name}</b> under your contract and the Digital Personal Data Protection Act, 2023.</p>
    <div className="card">{d.tasks.length ? <><Table empty="" head={['Person', 'What to do', 'Asked on']} rows={d.tasks.map(t => [whoText(whoOf(t.who_enc, p.org)), t.kind === 'erase' ? 'Erase all their data' : `Stop using their data for: ${t.purpose ?? t.purpose_code}`, day(t.created_at)])} />
      <hr /><Form action={confirmFromLink} submit="Yes, all of these are done" confirm="Is everything in this list finished in all your systems?" hidden={{ ...p, tasks: d.tasks.map(t => t.id).join(',') }}><p>Confirm only after the work is finished in all your systems. The names disappear from this page after that. If a law makes you keep something, write to <a href={`mailto:${org.contact_email}`}>{org.contact_email}</a> first.</p></Form></> : <p className="msg good">Nothing is waiting. Thank you.</p>}</div></main>
}
