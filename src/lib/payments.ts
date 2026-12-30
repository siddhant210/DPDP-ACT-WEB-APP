import 'server-only'
import { APP_NAME, APP_URL, PLANS, type Plan } from './config'
import { hmac, safeEqual } from './crypto'
import { audit, control, withOrg } from './db'
import { UserError } from './errors'

const GST = 0.18
export const priceWithGst = (p: Plan) => Math.round((PLANS[p].price ?? 0) * (1 + GST))
export const paymentsEnabled = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET)

/** Not used by any page now: plans are agreed directly and set on the Platform admin page. */
export async function createPaymentLink(orgId: string, plan: 'starter' | 'growth', email: string) {
  if (!paymentsEnabled()) throw new UserError('Online payment is not switched on yet. Please contact us.')
  const amount = priceWithGst(plan)
  const p = (await control.one('INSERT INTO payments (org_id, plan, amount_paise) VALUES ($1,$2,$3) RETURNING id', [orgId, plan, amount]))!
  const r = await fetch('https://api.razorpay.com/v1/payment_links', {
    method: 'POST', signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64') },
    body: JSON.stringify({ amount, currency: 'INR', reference_id: p.id, description: `${APP_NAME} ${PLANS[plan].name}, 1 year`, customer: { email }, callback_url: `${APP_URL}/app`, callback_method: 'get' }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !/^https:\/\//.test(j.short_url)) { console.error('razorpay', r.status); throw new UserError('The payment service did not answer. Please try again.') }
  await control.rows('UPDATE payments SET provider_link_id = $2 WHERE id = $1', [p.id, j.id])
  return j.short_url as string
}

/** Only this signed message from Razorpay can activate a plan. Repeats are harmless. */
export async function handlePaymentWebhook(raw: string, signature: string) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret || !safeEqual(hmac(secret, raw), signature)) return 401
  const e = JSON.parse(raw)
  if (e.event !== 'payment_link.paid') return 200
  const link = e.payload?.payment_link?.entity, pay = e.payload?.payment?.entity
  const known = await control.one('SELECT org_id FROM payments WHERE provider_link_id = $1', [link?.id])
  if (!known) return 200
  await withOrg(known.org_id, async tx => {
    const p = await tx.one(`UPDATE payments SET status = 'paid', paid_at = now(), provider_payment_id = $2 WHERE provider_link_id = $1 AND status = 'created' AND amount_paise = $3 RETURNING *`, [link.id, pay?.id, link.amount_paid])
    if (!p) return
    await tx.rows(`UPDATE organisations SET plan_expires_at = CASE WHEN plan = $2 THEN greatest(plan_expires_at, now()) ELSE now() END + interval '1 year', plan = $2 WHERE id = $1`, [p.org_id, p.plan])
    await audit(tx, p.org_id, { type: 'system', id: 'razorpay' }, 'billing.paid', `payment:${p.id}`, { plan: p.plan, amount_paise: p.amount_paise })
  })
  return 200
}
