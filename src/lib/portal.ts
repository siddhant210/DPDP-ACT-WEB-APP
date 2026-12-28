import 'server-only'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { control, withOrg, type Row, type Tx } from './db'
import { isProd } from './config'
import { decrypt, sha256 } from './crypto'
import type { Contact } from './contact'

export async function portalOrg(slug: string) {
  const o = await control.one('SELECT * FROM organisations WHERE slug = $1 AND suspended_at IS NULL', [slug])
  return o ?? notFound()
}
const cookieName = (org: Row) => `portal_${org.id.slice(0, 8)}`
export async function setPortalCookie(org: Row, token: string) {
  (await cookies()).set(cookieName(org), token, org.allowed_origins.length
    // Lets the form work inside the business's approved websites. Partitioned: the browser keeps it separate for each website.
    ? { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: `/p/${org.slug}`, maxAge: 3600 }
    : { httpOnly: true, secure: isProd, sameSite: 'lax', path: `/p/${org.slug}`, maxAge: 3600 })
}
export async function portalToken(org: Row) { return (await cookies()).get(cookieName(org))?.value }
export interface Visitor { contact: Contact; hash: string }
export async function visitor(org: Row): Promise<Visitor | null> {
  const token = await portalToken(org)
  if (!token) return null
  const s = await withOrg(org.id, tx => tx.one('SELECT * FROM principal_sessions WHERE org_id = $1 AND token_hash = $2 AND expires_at > now()', [org.id, sha256(token)]))
  return s ? { contact: { kind: s.contact_kind, value: decrypt(s.contact_enc, org.id) }, hash: s.contact_hash } : null
}
/** The only people a visitor can see: themselves, and those they are guardian for. */
export const peopleOf = (tx: Tx, orgId: string, v: Visitor) =>
  tx.rows('SELECT * FROM principals WHERE org_id = $1 AND erased_at IS NULL AND (contact_hash = $2 OR guardian_contact_hash = $2) ORDER BY contact_hash IS NULL, created_at', [orgId, v.hash])
