import { handlePaymentWebhook } from '@/lib/payments'
export async function POST(req: Request) { return new Response(null, { status: await handlePaymentWebhook(await req.text(), req.headers.get('x-razorpay-signature') ?? '') }) }
