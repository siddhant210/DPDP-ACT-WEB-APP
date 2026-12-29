'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { audit, control, withOrg } from '@/lib/db'
import { decrypt, encrypt, hashPassword, matchTotp, newRecoveryCode, newToken, recoveryHash, newTotpSecret, sha256, verifyPassword } from '@/lib/crypto'
import { checkLogin, clearSession, createSession, requireUser, setSessionCookie } from '@/lib/auth'
import { deliver, tellRecoveryUsed } from '@/lib/messages'
import { APP_NAME, APP_URL } from '@/lib/config'
import { clientIp, rateLimit } from '@/lib/http'
import { email, guard, password, read, text } from '@/lib/action'
import { UserError } from '@/lib/errors'
import { INDUSTRIES, templatePurposes } from '@/lib/templates'
import { acceptAgreements } from '@/lib/legal'
import type { Result } from '@/components/form'

async function sendToken(kind: 'verify' | 'reset', userId: string, to: string) {
  const token = newToken()
  await control.rows(`INSERT INTO user_tokens (token_hash, kind, user_id, email, expires_at) VALUES ($1,$2,$3,$4, now() + CASE WHEN $2 = 'reset' THEN interval '1 hour' ELSE interval '2 days' END)`, [sha256(token), kind, userId, to])
  await deliver({ channel: 'email', to, subject: kind === 'verify' ? `Confirm your email for ${APP_NAME}` : `Reset your ${APP_NAME} password`,
    text: `Open this link to continue:\n${APP_URL}/${kind}?token=${token}\n\nIf you did not ask for this, ignore this email.` })
}
const useToken = async (token: string, kind: string) => {
  const t = await control.one('UPDATE user_tokens SET used_at = now() WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > now() RETURNING *', [sha256(token), kind])
  if (!t) throw new UserError('This link has expired or was already used. Ask for a new one.')
  return t
}

async function createOrg(userId: string, f: { business: string; legal_name: string; industry: string; title: string; name: string }, ip: string, userEmail: string) {
  const base = f.business.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'business'
  const slug = `${base}-${newToken().replace(/[^a-z0-9]/gi, '').slice(0, 6).toLowerCase()}`
  const tpl = INDUSTRIES[f.industry]
  const org = (await control.one(`INSERT INTO organisations (slug, name, legal_name, industry, allow_children, age_check, contact_name, contact_email) VALUES ($1,$2,$3,$4,$5,$5,$6,$7) RETURNING id`,
    [slug, f.business, f.legal_name, f.industry, !!tpl.children, f.name, userEmail]))!.id as string
  await control.rows(`INSERT INTO memberships (org_id, user_id, role) VALUES ($1,$2,'owner')`, [org, userId])
  await acceptAgreements(org, userId, f.name, f.title, ip)
  await withOrg(org, async tx => {
    for (const p of templatePurposes(f.industry)) await tx.rows(`INSERT INTO purposes (org_id, code, name, description, data_items, legal_basis, legitimate_use_clause, tracking_or_ads, retention_days, translations) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [org, p.code, p.en[0], p.en[1], p.en[2], p.clause ? 'legitimate_use' : 'consent', p.clause ?? null, !!p.ads, p.days ?? 1095, { hi: { name: p.hi[0], description: p.hi[1], data_items: p.hi[2] } }])
    await tx.rows('INSERT INTO notice_drafts (org_id, texts) VALUES ($1,$2)', [org, {
      en: { intro: `${f.legal_name} ("we") collects and uses personal data for the purposes below. Please read them before you choose.` },
      hi: { intro: `${f.legal_name} ("हम") नीचे दिए गए उद्देश्यों के लिए व्यक्तिगत डेटा एकत्र और उपयोग करता है। चुनने से पहले कृपया इन्हें पढ़ें।` } }])
    await audit(tx, org, { type: 'staff', id: userId }, 'organisation.created', `organisation:${org}`, { industry: f.industry })
  })
  return org
}

const orgShape = { business: text(100), legal_name: text(200), industry: z.string().refine(v => Object.hasOwn(INDUSTRIES, v), 'choose one'), title: text(100), agree: z.literal('on', 'you must accept the agreements to continue') }

export async function signup(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const f = read({ name: text(100), email, password, ...orgShape }, form)
    const ip = await clientIp()
    await rateLimit('signup', ip, 20, 3600)
    const hash = await hashPassword(f.password)
    const u = await control.one('INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id', [f.email, f.name, hash])
    if (!u) {
      // Same answer on screen either way, so nobody can test which emails have accounts.
      await deliver({ channel: 'email', to: f.email, subject: `You already have a ${APP_NAME} account`, text: `Someone tried to sign up with this email. Log in or reset your password: ${APP_URL}/login` })
    } else {
      await createOrg(u.id, f, ip, f.email)
      await sendToken('verify', u.id, f.email)
    }
    return { ok: 'Check your email. Open the link we sent, then log in.' }
  })
}
export async function addOrganisation(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const s = await requireUser()
    if (!s.verified) redirect('/verify-email')
    await rateLimit('new-org', s.userId, 5, 86400)
    const org = await createOrg(s.userId, { ...read(orgShape, form), name: s.name }, await clientIp(), s.email)
    await control.rows('UPDATE sessions SET org_id = $2 WHERE token_hash = $1', [s.tokenHash, org])
    redirect('/app')
  })
}
export async function login(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const f = read({ email, password: z.string().max(200), code: z.string().max(20).default('') }, form)
    const r = await checkLogin(f.email, f.password, f.code, await clientIp())
    if ('needCode' in r) return { step: 'code' }
    await setSessionCookie(await createSession(r.userId, 'web'))
    if (r.recovery) { await tellRecoveryUsed(f.email); redirect('/account#two-step') }
    redirect('/app')
  }).then(r => r.error && form.has('code') ? { ...r, step: 'code' } : r)
}
export async function logout(): Promise<Result> { await clearSession(await requireUser()); redirect('/login') }

export async function resendVerification(): Promise<Result> {
  return guard(async () => {
    const s = await requireUser()
    if (s.verified) redirect('/app')
    await rateLimit('verify', s.userId, 5, 3600)
    await sendToken('verify', s.userId, s.email)
    return { ok: 'Sent. Check your email.' }
  })
}
export async function verifyEmail(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const t = await useToken(read({ token: text() }, form).token, 'verify')
    await control.rows('UPDATE users SET email_verified_at = now() WHERE id = $1', [t.user_id])
    redirect('/app')
  })
}
export async function forgot(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const f = read({ email }, form)
    await rateLimit('forgot-ip', await clientIp(), 30, 3600); await rateLimit('forgot', f.email, 4, 3600)
    const u = await control.one('SELECT id FROM users WHERE email = $1', [f.email])
    if (u) await sendToken('reset', u.id, f.email)
    return { ok: 'If that email has an account, a reset link is on its way.' }
  })
}
export async function reset(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const f = read({ token: text(), password }, form)
    const t = await useToken(f.token, 'reset')
    await control.rows('UPDATE users SET password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1', [t.user_id, await hashPassword(f.password)])
    await control.rows('DELETE FROM sessions WHERE user_id = $1', [t.user_id])
    await deliver({ channel: 'email', to: t.email, subject: `Your ${APP_NAME} password was changed`, text: `If this was not you, reset it now: ${APP_URL}/forgot` }).catch(() => {})
    redirect('/login?done=reset')
  })
}
export async function acceptInvite(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const { token } = read({ token: text() }, form)
    await rateLimit('invite', await clientIp(), 30, 3600)
    const t = await control.one(`SELECT * FROM user_tokens WHERE token_hash = $1 AND kind = 'invite' AND used_at IS NULL AND expires_at > now()`, [sha256(token)])
    if (!t) throw new UserError('This invitation has expired or was already used.')
    let user = await control.one('SELECT id FROM users WHERE email = $1', [t.email])
    if (user) {
      const s = await requireUser()
      if (s.userId !== user.id) throw new UserError(`Log in as ${t.email} first, then open this link again.`)
      await useToken(token, 'invite')
    } else {
      const f = read({ name: text(100), password }, form), hash = await hashPassword(f.password)
      await useToken(token, 'invite')
      user = (await control.one('INSERT INTO users (email, name, password_hash, email_verified_at) VALUES ($1,$2,$3,now()) RETURNING id', [t.email, f.name, hash]))!
      await setSessionCookie(await createSession(user.id, 'web'))
    }
    // An existing membership (for example the owner's) is never changed by an invitation.
    await control.rows('INSERT INTO memberships (org_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [t.org_id, user.id, t.role])
    await control.rows('UPDATE sessions SET org_id = $2 WHERE user_id = $1', [user.id, t.org_id])
    await withOrg(t.org_id, tx => audit(tx, t.org_id, { type: 'staff', id: user!.id }, 'team.joined', `user:${user!.id}`, { role: t.role }))
    redirect('/app')
  })
}

export async function startMfa(): Promise<Result> {
  return guard(async () => {
    const s = await requireUser()
    if (!s.verified) redirect('/verify-email')
    if (s.mfa) throw new UserError('Two-step login is already on.')
    await control.rows('UPDATE users SET totp_secret_enc = $2 WHERE id = $1 AND NOT totp_enabled', [s.userId, encrypt(newTotpSecret(), s.userId)])
    revalidatePath('/account')
    return {}
  })
}
async function makeCodes(userId: string) {
  const codes = Array.from({ length: 8 }, newRecoveryCode)
  await control.rows('WITH gone AS (DELETE FROM user_recovery_codes WHERE user_id = $1) INSERT INTO user_recovery_codes (user_id, code_hash) SELECT $1, unnest($2::text[])', [userId, codes.map(c => recoveryHash(userId, c))])
  return codes
}
export async function confirmMfa(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const s = await requireUser(), f = read({ code: text(10) }, form)
    await rateLimit('mfa', s.userId, 10, 900)
    const u = (await control.one(`SELECT CASE WHEN totp_enabled THEN CASE WHEN totp_next_at > now() - interval '15 minutes' THEN totp_next_enc END ELSE totp_secret_enc END AS enc FROM users WHERE id = $1`, [s.userId]))!
    if (!u.enc) throw new UserError('This took too long. Start again.')
    const step = matchTotp(decrypt(u.enc, s.userId), f.code.replace(/\s/g, ''), 0)
    if (!step) throw new UserError('That code is wrong. Check that your phone’s time is correct.')
    await control.rows('UPDATE users SET totp_secret_enc = $3, totp_next_enc = NULL, totp_next_at = NULL, totp_enabled = true, totp_last_step = $2 WHERE id = $1', [s.userId, step, u.enc])
    await control.rows('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [s.userId, s.tokenHash])
    return { codes: await makeCodes(s.userId) }
  })
}
/** Sensitive changes need the password and a current code (or a recovery code) again. */
async function prove(form: FormData) {
  const s = await requireUser(), f = read({ current: z.string().max(200), code: text(20) }, form)
  if (!s.mfa) throw new UserError('Turn on two-step login first.')
  await checkLogin(s.email, f.current, f.code, await clientIp())
  return s
}
export async function newCodes(_: Result, form: FormData): Promise<Result> {
  return guard(async () => ({ codes: await makeCodes((await prove(form)).userId) }))
}
export async function newPhone(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const s = await prove(form)
    await control.rows('UPDATE users SET totp_next_enc = $2, totp_next_at = now() WHERE id = $1', [s.userId, encrypt(newTotpSecret(), s.userId)])
    await deliver({ channel: 'email', to: s.email, subject: `Two-step login is being moved to a new phone`, text: `Someone started moving two-step login for your ${APP_NAME} account to a new phone. If this was not you, change your password now: ${APP_URL}/forgot` }).catch(() => {})
    revalidatePath('/account')
    return {}
  })
}
export async function cancelPhone(): Promise<Result> {
  return guard(async () => { const s = await requireUser(); await control.rows('UPDATE users SET totp_next_enc = NULL, totp_next_at = NULL WHERE id = $1', [s.userId]); revalidatePath('/account'); return {} })
}
async function recheck(userId: string, pass: string) {
  await rateLimit('recheck', userId, 8, 900)
  const u = (await control.one('SELECT password_hash FROM users WHERE id = $1', [userId]))!
  if (!(await verifyPassword(pass, u.password_hash))) throw new UserError('Your current password is wrong.')
}
export async function changePassword(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const s = await requireUser(), f = read({ current: z.string().max(200), password }, form)
    await recheck(s.userId, f.current)
    await control.rows('UPDATE users SET password_hash = $2 WHERE id = $1', [s.userId, await hashPassword(f.password)])
    await control.rows('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [s.userId, s.tokenHash])
    return { ok: 'Password changed. Other devices were logged out.' }
  })
}
export async function switchOrg(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const s = await requireUser(), f = read({ org: z.uuid() }, form)
    if (!await control.one('SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2', [f.org, s.userId])) throw new UserError('Not found.')
    await control.rows('UPDATE sessions SET org_id = $2 WHERE token_hash = $1', [s.tokenHash, f.org])
    redirect('/app')
  })
}
/** Google Play requires a way to delete an account, in the app and on the web. */
export async function deleteAccount(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const s = await requireUser(), f = read({ current: z.string().max(200) }, form)
    await recheck(s.userId, f.current)
    const sole = await control.one(`SELECT o.name FROM memberships m JOIN organisations o ON o.id = m.org_id WHERE m.user_id = $1 AND m.role = 'owner'
      AND NOT EXISTS (SELECT 1 FROM memberships x WHERE x.org_id = m.org_id AND x.role = 'owner' AND x.user_id <> m.user_id)`, [s.userId])
    if (sole) throw new UserError(`You are the only owner of ${sole.name}. Make someone else an owner first, or email us to close the organisation.`)
    await clearSession(s)
    await control.rows('DELETE FROM user_tokens WHERE email = $1', [s.email])
    await control.rows('DELETE FROM users WHERE id = $1', [s.userId])
    redirect('/')
  })
}
