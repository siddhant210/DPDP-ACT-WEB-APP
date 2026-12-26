import { expect, it } from 'vitest'
import { control } from '@/lib/db'
import { hmac } from '@/lib/crypto'
import { handlePaymentWebhook } from '@/lib/payments'
it('activates a plan only for a signed, matching payment, and only once', async () => {
  process.env.RAZORPAY_WEBHOOK_SECRET = 's3'
  const org = (await control.one(`INSERT INTO organisations (slug, name, legal_name, industry) VALUES ('pay-org','p','p','other') RETURNING id`))!.id
  await control.rows(`INSERT INTO payments (org_id, plan, amount_paise, provider_link_id) VALUES ($1,'growth',500,'plink_1')`, [org])
  const msg = (amount: number) => JSON.stringify({ event: 'payment_link.paid', payload: { payment_link: { entity: { id: 'plink_1', amount_paid: amount } }, payment: { entity: { id: 'pay_1' } } } })
  const plan = async () => (await control.one('SELECT plan, plan_expires_at FROM organisations WHERE id = $1', [org]))!
  expect(await handlePaymentWebhook(msg(500), 'bad')).toBe(401)
  expect(await handlePaymentWebhook(msg(1), hmac('s3', msg(1)))).toBe(200)
  expect((await plan()).plan).toBe('trial')
  await handlePaymentWebhook(msg(500), hmac('s3', msg(500)))
  const first = await plan()
  expect(first.plan).toBe('growth')
  await handlePaymentWebhook(msg(500), hmac('s3', msg(500)))
  expect(await plan()).toEqual(first)
})
