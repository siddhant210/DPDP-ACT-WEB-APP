import Link from 'next/link'
import { Form } from '@/components/form'
import { Password } from '@/components/password'
import { sha256 } from '@/lib/crypto'
import { control } from '@/lib/db'
import { reset } from '../actions'
export const metadata = { title: 'Choose a new password' }
export default async function P({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams
  const ok = await control.one(`SELECT 1 FROM user_tokens WHERE token_hash = $1 AND kind = 'reset' AND used_at IS NULL AND expires_at > now()`, [sha256(token)])
  if (!ok) return <main className="wrap narrow"><div className="card"><h1>This link no longer works</h1><p>It is older than 1 hour, or was already used.</p><Link className="btn wide" href="/forgot">Send a new link</Link></div></main>
  return <main className="wrap narrow"><div className="card"><h1>Choose a new password</h1><p className="muted">You will be logged out on every device.</p><Form action={reset} submit="Save password" hidden={{ token }}><Password label="New password" isNew /></Form></div></main>
}
