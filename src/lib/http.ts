import 'server-only'
import { headers } from 'next/headers'
import { control } from './db'
import { UserError } from './errors'
import { keyedHash } from './crypto'

/** Only trusts X-Forwarded-For entries added by our own proxies, counted from the right. */
export function ipFrom(h: Headers) {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0)
  const list = (h.get('x-forwarded-for') ?? '').split(',').map(s => s.trim()).filter(Boolean)
  return (hops > 0 && list.at(-hops)) || 'direct'
}
export const clientIp = async () => ipFrom(await headers())

export async function rateLimit(name: string, id: string, max: number, seconds: number) {
  const row = await control.one<{ count: number }>(`
    INSERT INTO rate_limits (key, count, resets_at) VALUES ($1, 1, now() + make_interval(secs => $2))
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.resets_at < now() THEN 1 ELSE rate_limits.count + 1 END,
      resets_at = CASE WHEN rate_limits.resets_at < now() THEN excluded.resets_at ELSE rate_limits.resets_at END
    RETURNING count`, [`${name}:${keyedHash(id)}`, seconds])
  if (row!.count > max) throw new UserError('Too many attempts. Please wait and try again.', 429)
}

/** Remembers something for a short time, without storing who it is about. */
export const flag = (key: string, seconds: number) => control.rows(`INSERT INTO rate_limits (key, count, resets_at) VALUES ($1, 1, now() + make_interval(secs => $2)) ON CONFLICT (key) DO UPDATE SET resets_at = excluded.resets_at`, [keyedHash('flag', key), seconds])
export const flagged = async (key: string) => !!await control.one('SELECT 1 FROM rate_limits WHERE key = $1 AND resets_at > now()', [keyedHash('flag', key)])
