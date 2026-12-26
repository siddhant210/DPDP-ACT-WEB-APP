import { Form } from '@/components/form'
import { verifyEmail } from '../actions'
export default async function P({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token = '' } = await searchParams; return <main className="wrap narrow"><div className="card"><h1>Confirm your email</h1><Form action={verifyEmail} submit="Confirm" hidden={{ token }} /></div></main> }
