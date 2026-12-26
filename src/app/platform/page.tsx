import { requirePlatformAdmin } from '@/lib/auth'
import { control } from '@/lib/db'
import { PLANS, type Plan } from '@/lib/config'
import { Form } from '@/components/form'
import { day } from '@/components/ui'
import { setPlan } from './actions'
export const metadata = { title: 'Platform' }
/** Your own view of customers. It deliberately cannot open any customer's personal data. */
export default async function P() {
  await requirePlatformAdmin()
  const orgs = await control.rows(`SELECT o.*, (SELECT string_agg(u.email, ', ') FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = o.id AND m.role = 'owner') AS owners FROM organisations o ORDER BY o.created_at DESC LIMIT 500`)
  const paid = (await control.one(`SELECT coalesce(sum(amount_paise), 0) AS n FROM payments WHERE status = 'paid'`))!.n
  return <main className="wrap"><h1>Customers</h1><p>{orgs.length} organisations. ₹{(Number(paid) / 100).toLocaleString('en-IN')} received, GST included.</p>{orgs.map(o => <div className="card" key={o.id}><div className="row between"><span><b>{o.name}</b> <small>{o.legal_name} · {o.industry} · {o.owners}</small></span><span className="row"><span className="tag">{o.plan}, until {day(o.plan_expires_at)}</span>{o.suspended_at && <span className="tag bad">Suspended</span>}</span></div><details><summary>Change</summary><Form action={setPlan} submit="Save" tone="plain" hidden={{ org: o.id }}><div className="grid"><label>Plan<select name="plan" defaultValue={o.plan}>{Object.entries(PLANS).map(([k, p]) => <option key={k} value={k}>{(p as (typeof PLANS)[Plan]).name}</option>)}</select></label><label>Valid until<input type="date" name="until" defaultValue={new Date(o.plan_expires_at).toISOString().slice(0, 10)} required /></label></div><label className="check"><input type="checkbox" name="suspended" defaultChecked={!!o.suspended_at} />Suspended. This also closes the business’s public page, so people cannot withdraw consent there.</label></Form></details></div>)}</main>
}
