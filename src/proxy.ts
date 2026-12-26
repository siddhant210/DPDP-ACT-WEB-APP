import { NextResponse, type NextRequest } from 'next/server'

export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const dev = process.env.NODE_ENV !== 'production'
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`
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
