import { requireStaff } from '@/lib/auth'
import { control, withOrg } from '@/lib/db'
import { COMPANY, PLANS, type Plan } from '@/lib/config'
import { paymentsEnabled, priceWithGst } from '@/lib/payments'
import { Form } from '@/components/form'
import { day, Table } from '@/components/ui'
import { buy } from '../actions'
export const metadata = { title: 'Billing' }
const rupees = (p: number) => `₹${(p / 100).toLocaleString('en-IN')}`
export default async function P() {
  const s = await requireStaff('own'), n = (await withOrg(s.orgId, tx => tx.one('SELECT count(*) AS n FROM principals WHERE org_id = $1 AND erased_at IS NULL', [s.orgId])))!.n, plan = PLANS[s.org.plan as Plan]
  const paid = await control.rows(`SELECT * FROM payments WHERE org_id = $1 AND status = 'paid' ORDER BY paid_at DESC`, [s.orgId])
  return <><h1>Billing</h1><div className="card"><h2>{plan.name}</h2><p>{n.toLocaleString('en-IN')} of {plan.people === Number.MAX_SAFE_INTEGER ? 'unlimited' : plan.people.toLocaleString('en-IN')} people used. Valid until {day(s.org.plan_expires_at)}.</p><p>If a plan ends, new people cannot be added after 7 days. Withdrawals, requests and grievances always keep working.</p></div>
    <div className="grid tiles">{(['starter', 'growth'] as const).map(p => <div className="tile" key={p}><h3>{PLANS[p].name}</h3><b>{rupees(priceWithGst(p))}</b><p>One year, GST included. Up to {PLANS[p].people.toLocaleString('en-IN')} people.</p>{paymentsEnabled() ? <Form action={buy} submit={`Buy ${PLANS[p].name}`} hidden={{ plan: p }} /> : <small>Online payment is not switched on yet.</small>}</div>)}<div className="tile"><h3>Enterprise</h3><b>Talk to us</b><p>More people, your own contract or your own servers.</p>{COMPANY.email && <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>}</div></div>
    <div className="card"><h2>Payments</h2><Table empty="No payments yet." head={['Date', 'Plan', 'Amount', 'Reference']} rows={paid.map(p => [day(p.paid_at), p.plan, rupees(p.amount_paise), p.provider_payment_id])} /></div></>
}
