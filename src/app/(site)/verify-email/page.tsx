import { Form } from '@/components/form'
import { requireUser } from '@/lib/auth'
import { resendVerification } from '../actions'
export default async function P() { const s = await requireUser(); return <main className="wrap narrow"><div className="card"><h1>Confirm your email</h1><p>Open the link we sent to {s.email}.</p><Form action={resendVerification} submit="Send it again" tone="plain" /></div></main> }
