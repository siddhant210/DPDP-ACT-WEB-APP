import { Form } from '@/components/form'
import { control } from '@/lib/db'
import { sha256 } from '@/lib/crypto'
import { acceptInvite } from '../actions'
export default async function P({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams
  const t = await control.one(`SELECT t.email, t.role, o.name, EXISTS (SELECT 1 FROM users u WHERE u.email = t.email) AS known FROM user_tokens t JOIN organisations o ON o.id = t.org_id WHERE t.token_hash = $1 AND t.kind = 'invite' AND t.used_at IS NULL AND t.expires_at > now()`, [sha256(token)])
  if (!t) return <main className="wrap narrow"><div className="card"><h1>Invitation not valid</h1><p>It has expired or was already used. Ask for a new one.</p></div></main>
  return <main className="wrap narrow"><div className="card"><h1>Join {t.name}</h1><p>You were invited as {t.role} with {t.email}.</p><Form action={acceptInvite} submit="Join" hidden={{ token }}>{!t.known && <><label>Your name<input name="name" required /></label><label>Password<small>At least 12 characters</small><input name="password" type="password" minLength={12} autoComplete="new-password" required /></label></>}</Form></div></main>
}
