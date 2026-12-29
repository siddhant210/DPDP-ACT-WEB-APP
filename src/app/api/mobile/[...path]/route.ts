import { z } from 'zod'
import { bearer, body, respond } from '@/lib/api'
import { tellRecoveryUsed } from '@/lib/messages'
import { can, checkLogin, createSession, readSession, type Role } from '@/lib/auth'
import { REQUIRE_MFA } from '@/lib/config'
import { control, audit, withOrg } from '@/lib/db'
import { open, verifyPassword } from '@/lib/crypto'
import { ipFrom, rateLimit } from '@/lib/http'
import { UserError } from '@/lib/errors'
import { reveal } from '@/lib/domain/principals'
import { closeRequest, newRef } from '@/lib/domain/requests'
import { boardDeadline } from '@/lib/domain/breach'

async function staff(req: Request) {
  const s = await readSession(bearer(req), 'mobile')
  if (!s) throw new UserError('Please log in again.', 401)
  if (!s.orgId || !s.role || !s.verified || (REQUIRE_MFA && !s.mfa)) throw new UserError('Finish setting up your account on the website first.', 403)
  return { ...s, orgId: s.orgId, role: s.role as Role, org: s.org! }
}
type Ctx = { params: Promise<{ path: string[] }> }

export const GET = async (req: Request, ctx: Ctx) => { const [what, id] = (await ctx.params).path; return respond(async () => {
  const s = await staff(req)
  return withOrg(s.orgId, async tx => {
    if (what === 'home') {
      const c = (await tx.one(`SELECT (SELECT count(*) FROM principals WHERE org_id=$1 AND erased_at IS NULL) people, (SELECT count(*) FROM requests WHERE org_id=$1 AND closed_at IS NULL) open_requests,
        (SELECT count(*) FROM requests WHERE org_id=$1 AND closed_at IS NULL AND due_at < now()) late_requests, (SELECT count(*) FROM breaches WHERE org_id=$1 AND closed_at IS NULL) open_breaches, (SELECT count(*) FROM principals WHERE org_id=$1 AND guardian_status='pending' AND erased_at IS NULL) guardian_checks`, [s.orgId]))!
      return { organisation: s.org.name, slug: s.org.slug, name: s.name, role: s.role, counts: c }
    }
    if (what === 'breaches') return { items: (await tx.rows('SELECT id, ref, title, aware_at, board_initial_at, board_detailed_at, principals_notified_at, closed_at FROM breaches WHERE org_id = $1 ORDER BY closed_at IS NOT NULL, aware_at DESC LIMIT 100', [s.orgId])).map(b => ({ ...b, due_at: boardDeadline(b) })) }
    if (!can(s.role, 'handle')) throw new UserError('Your role does not allow this.', 403)
    if (what === 'requests' && !id) return { items: await tx.rows('SELECT id, ref, kind, status, due_at, created_at, closed_at FROM requests WHERE org_id = $1 ORDER BY closed_at IS NOT NULL, due_at LIMIT 100', [s.orgId]) }
    if (what === 'requests') {
      const r = await tx.one('SELECT * FROM requests WHERE org_id = $1 AND id = $2', [s.orgId, z.uuid().parse(id)])
      if (!r) throw new UserError('Not found.', 404)
      const p = reveal(s.orgId, (await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2', [s.orgId, r.principal_id]))!)
      await audit(tx, s.orgId, { type: 'staff', id: s.userId }, 'request.viewed', `request:${r.id}`, { app: true })
      return { id: r.id, ref: r.ref, kind: r.kind, status: r.status, due_at: r.due_at, closed_at: r.closed_at, person: p.name ?? 'Erased person', details: r.details_enc ? JSON.parse(open(r.details_enc, s.orgId)!).text ?? '' : '', answer: open(r.response_enc, s.orgId) }
    }
    throw new UserError('Not found.', 404)
  })
}) }

export const POST = async (req: Request, ctx: Ctx) => { const [what, id] = (await ctx.params).path; return respond(async () => {
  const b = await body(req)
  if (what === 'login') {
    const f = z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string().max(200), code: z.string().max(20).default('') }).parse(b)
    const r = await checkLogin(f.email, f.password, f.code, ipFrom(req.headers))
    if ('recovery' in r) await tellRecoveryUsed(f.email)
    return 'needCode' in r ? { need_code: true } : { token: await createSession(r.userId, 'mobile') }
  }
  if (what === 'logout') { const s = await readSession(bearer(req), 'mobile'); if (s) await control.rows('DELETE FROM sessions WHERE token_hash = $1', [s.tokenHash]); return { ok: true } }
  const s = await staff(req), actor = { type: 'staff', id: s.userId } as const
  if (what === 'requests') {
    if (!can(s.role, 'handle')) throw new UserError('Your role does not allow this.', 403)
    const f = z.object({ outcome: z.enum(['resolved', 'rejected']), response: z.string().max(5000) }).parse(b), rid = z.uuid().parse(id)
    await withOrg(s.orgId, async tx => {
      const r = await tx.one('SELECT kind FROM requests WHERE org_id = $1 AND id = $2', [s.orgId, rid])
      if (r?.kind === 'erasure' && f.outcome === 'resolved' && !can(s.role, 'manage')) throw new UserError('Only an owner, admin or DPO can approve an erasure.', 403)
      await closeRequest(tx, s.orgId, rid, f.outcome, f.response, actor)
    })
    return { ok: true }
  }
  if (what === 'breaches') {
    if (!can(s.role, 'manage')) throw new UserError('Only an owner, admin or DPO can record a breach.', 403)
    const f = z.object({ title: z.string().trim().min(1).max(200), nature: z.string().trim().min(1).max(4000) }).parse(b)
    return withOrg(s.orgId, async tx => {
      const r = (await tx.one('INSERT INTO breaches (org_id, ref, title, nature, aware_at) VALUES ($1,$2,$3,$4,now()) RETURNING id, ref', [s.orgId, newRef('BR'), f.title, f.nature]))!
      await audit(tx, s.orgId, actor, 'breach.opened', `breach:${r.id}`, { ref: r.ref, app: true })
      return r
    })
  }
  if (what === 'delete-account') {
    const f = z.object({ password: z.string().max(200) }).parse(b)
    await rateLimit('recheck', s.userId, 8, 900)
    if (!await verifyPassword(f.password, (await control.one('SELECT password_hash FROM users WHERE id = $1', [s.userId]))!.password_hash)) throw new UserError('Your password is wrong.')
    if (await control.one(`SELECT 1 FROM memberships m WHERE m.user_id = $1 AND m.role = 'owner' AND NOT EXISTS (SELECT 1 FROM memberships x WHERE x.org_id = m.org_id AND x.role = 'owner' AND x.user_id <> m.user_id)`, [s.userId])) throw new UserError('You are the only owner of an organisation. Make someone else an owner first.')
    await control.rows('DELETE FROM user_tokens WHERE email = $1', [s.email])
    await control.rows('DELETE FROM users WHERE id = $1', [s.userId])
    return { ok: true }
  }
  throw new UserError('Not found.', 404)
}) }
