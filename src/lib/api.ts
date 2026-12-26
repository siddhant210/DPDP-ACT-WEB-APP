import 'server-only'
import { z } from 'zod'
import { control, type Tx } from './db'
import { sha256 } from './crypto'
import { UserError } from './errors'
import { rateLimit } from './http'
import { parseContact } from './contact'
import { findByContact } from './domain/principals'

export async function respond(fn: () => Promise<object>) {
  try { return Response.json(await fn()) } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: e.status })
    if (e instanceof z.ZodError) return Response.json({ error: 'Invalid request', issues: e.issues.map(i => ({ field: i.path.join('.'), problem: i.message })) }, { status: 400 })
    if (e instanceof SyntaxError) return Response.json({ error: 'The body must be JSON.' }, { status: 400 })
    console.error('api failed', e instanceof Error ? e.stack : e)
    return Response.json({ error: 'Something went wrong.' }, { status: 500 })
  }
}
export const bearer = (req: Request) => /^Bearer (\S{20,200})$/.exec(req.headers.get('authorization') ?? '')?.[1]
export async function body(req: Request) {
  const raw = await req.text()
  if (raw.length > 100_000) throw new UserError('The body is too large.', 413)
  return JSON.parse(raw) as unknown
}
export async function apiKey(req: Request) {
  const key = bearer(req)
  const k = key && await control.one(`UPDATE api_keys k SET last_used_at = now() FROM organisations o WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND o.id = k.org_id AND o.suspended_at IS NULL RETURNING k.id, k.org_id`, [sha256(key)])
  if (!k) throw new UserError('Missing or wrong API key.', 401)
  await rateLimit('api', k.id, 1200, 60)
  return k as { id: string; org_id: string }
}
/** A person is named by contact, by your own reference, or by our id. */
export const who = { contact: z.string().max(254).optional(), external_ref: z.string().min(1).max(200).optional(), principal_id: z.uuid().optional() }
export async function findPerson(tx: Tx, org: string, w: { contact?: string; external_ref?: string; principal_id?: string }) {
  if (w.principal_id) return tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2 AND erased_at IS NULL', [org, w.principal_id])
  if (w.external_ref) {
    const r = await tx.rows('SELECT * FROM principals WHERE org_id = $1 AND external_ref = $2 LIMIT 2', [org, w.external_ref])
    if (r.length > 1) throw new UserError('That external_ref belongs to more than one person.', 409)
    return r[0]
  }
  if (w.contact) return findByContact(tx, org, parseContact(w.contact))
  throw new UserError('Send contact, external_ref or principal_id.')
}
