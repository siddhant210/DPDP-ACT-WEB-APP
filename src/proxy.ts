import { control } from '@/lib/db'
import { NextResponse, type NextRequest } from 'next/server'

/** Only websites that a business approved may show its consent page inside their own page. */
const seen = new Map<string, { at: number; origins: string }>()
async function framers(path: string) {
  const slug = /^\/p\/([a-z0-9-]{3,50})(\/|$)/.exec(path)?.[1]
  if (!slug) return "'none'"
  const hit = seen.get(slug)
  if (hit && hit.at > Date.now() - 30_000) return hit.origins
  let origins = "'none'"
  try { origins = (await control.one('SELECT allowed_origins FROM organisations WHERE slug = $1 AND suspended_at IS NULL', [slug]))?.allowed_origins.join(' ') || "'none'" } catch { return origins }
  if (seen.size > 5000) seen.clear()
  seen.set(slug, { at: Date.now(), origins })
  return origins
}

export async function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const dev = process.env.NODE_ENV !== 'production'
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors ${await framers(req.nextUrl.pathname)}`
  const headers = new Headers(req.headers)
  headers.set('content-security-policy', csp)
  headers.set('x-nonce', nonce)
  const res = NextResponse.next({ request: { headers } })
  res.headers.set('content-security-policy', csp)
  res.headers.set('x-content-type-options', 'nosniff')
  res.headers.set('referrer-policy', 'strict-origin')
  res.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()')
  if (!dev) res.headers.set('strict-transport-security', 'max-age=63072000; includeSubDomains')
  if (!req.nextUrl.pathname.startsWith('/widget.js')) res.headers.set('cache-control', 'private, no-store')
  return res
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'] }
