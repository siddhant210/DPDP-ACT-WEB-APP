import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { control, type Row } from './db'
import { isProd, PLATFORM_ADMINS, REQUIRE_MFA } from './config'
import { decrypt, matchTotp, newToken, recoveryHash, sha256, verifyPassword } from './crypto'
import { rateLimit } from './http'
import { UserError } from './errors'

export type Role = 'owner' | 'admin' | 'dpo' | 'agent' | 'auditor'
export const CAN = {
  view: ['owner', 'admin', 'dpo', 'agent', 'auditor'],
  handle: ['owner', 'admin', 'dpo', 'agent'],
  manage: ['owner', 'admin', 'dpo'],
  admin: ['owner', 'admin'],
  own: ['owner'],
} satisfies Record<string, Role[]>
export type Ability = keyof typeof CAN
export const can = (role: Role, a: Ability) => (CAN[a] as Role[]).includes(role)

export interface Session { userId: string; email: string; name: string; mfa: boolean; verified: boolean; orgId: string | null; role: Role | null; org: Row | null; tokenHash: string }

const COOKIE = isProd ? '__Host-session' : 'session'

export async function readSession(token: string | undefined, kind: 'web' | 'mobile'): Promise<Session | null> {
  if (!token) return null
  const tokenHash = sha256(token)
  // Web sessions also end after 2 idle hours.
  const r = await control.one(`
    UPDATE sessions s SET last_seen_at = now() FROM users u
    WHERE s.token_hash = $1 AND s.kind = $2 AND u.id = s.user_id AND s.expires_at > now()
      AND (s.kind = 'mobile' OR s.last_seen_at > now() - interval '2 hours')
    RETURNING s.org_id, u.id, u.email, u.name, u.totp_enabled, u.email_verified_at`, [tokenHash, kind])
  if (!r) return null
  const m = r.org_id ? await control.one(`SELECT m.role, to_jsonb(o) AS org FROM memberships m JOIN organisations o ON o.id = m.org_id
    WHERE m.org_id = $1 AND m.user_id = $2 AND o.suspended_at IS NULL`, [r.org_id, r.id]) : undefined
  return { userId: r.id, email: r.email, name: r.name, mfa: r.totp_enabled, verified: !!r.email_verified_at,
    orgId: m ? r.org_id : null, role: m?.role ?? null, org: m?.org ?? null, tokenHash }
}
export const currentSession = async () => readSession((await cookies()).get(COOKIE)?.value, 'web')

export async function requireUser() {
  return (await currentSession()) ?? redirect('/login')
}
export type Staff = Session & { orgId: string; role: Role; org: Row }
/** Every staff page and action goes through here. */
export async function requireStaff(ability: Ability = 'view'): Promise<Staff> {
  const s = await requireUser()
  if (!s.verified) redirect('/verify-email')
  if (REQUIRE_MFA && !s.mfa) redirect('/account')
  if (!s.orgId || !s.role) redirect('/account')
  if (!can(s.role!, ability)) throw new UserError('Your role does not allow this.', 403)
  return s as Staff
}
export async function requirePlatformAdmin() {
  const s = await requireUser()
  if (!s.verified || !s.mfa || !PLATFORM_ADMINS.includes(s.email)) redirect('/account')
  return s
}

export async function createSession(userId: string, kind: 'web' | 'mobile') {
  const token = newToken()
  await control.rows(`INSERT INTO sessions (token_hash, user_id, org_id, kind, expires_at)
    VALUES ($1, $2, (SELECT m.org_id FROM memberships m JOIN organisations o ON o.id = m.org_id
      WHERE m.user_id = $2 AND o.suspended_at IS NULL ORDER BY m.created_at LIMIT 1), $3,
      now() + CASE WHEN $3 = 'mobile' THEN interval '30 days' ELSE interval '12 hours' END)`, [sha256(token), userId, kind])
  return token
}
export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/', maxAge: 12 * 3600 })
}
export async function clearSession(s: Session) {
  await control.rows('DELETE FROM sessions WHERE token_hash = $1', [s.tokenHash]);
  (await cookies()).delete(COOKIE)
}

/** Checks password and authenticator code. Returns the user id, or asks for the code. */
export async function checkLogin(email: string, password: string, code: string, ip: string): Promise<{ userId: string; recovery?: boolean } | { needCode: true }> {
  await rateLimit('login-ip', ip, 60, 900)
  await rateLimit('login', email, 10, 900)
  const u = await control.one('SELECT id, password_hash, totp_secret_enc, totp_enabled, totp_last_step FROM users WHERE email = $1', [email])
  if (!(await verifyPassword(password, u?.password_hash)) || !u) throw new UserError('Wrong email or password.', 401)
  if (u.totp_enabled) {
    if (!code) return { needCode: true }
    if (/[a-z]/i.test(code) || code.replace(/\W/g, '').length === 10) { // a recovery code, for a lost phone
      const used = await control.one('UPDATE user_recovery_codes SET used_at = now() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING 1', [u.id, recoveryHash(u.id, code)])
      if (!used) throw new UserError('That recovery code is wrong or already used.', 401)
      return { userId: u.id, recovery: true }
    }
    const step = matchTotp(decrypt(u.totp_secret_enc, u.id), code.replace(/\s/g, ''), u.totp_last_step)
    const claimed = step && await control.one('UPDATE users SET totp_last_step = $2 WHERE id = $1 AND totp_last_step < $2 RETURNING id', [u.id, step])
    if (!claimed) throw new UserError('That code is wrong or already used.', 401)
  }
  return { userId: u.id }
}
