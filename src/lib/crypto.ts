import 'server-only'
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

function key(name: 'ENCRYPTION_KEY' | 'HASH_KEY') {
  const k = Buffer.from(process.env[name] ?? '', 'base64')
  if (k.length !== 32) throw new Error(`${name} must be 32 random bytes in base64 (run: npm run keys)`)
  return k
}

/** AES-256-GCM. The scope (organisation id) is authenticated, so a value cannot be moved between tenants. */
export function encrypt(text: string, scope: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key('ENCRYPTION_KEY'), iv)
  c.setAAD(Buffer.from(scope))
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
export function decrypt(value: string, scope: string) {
  if (!value.startsWith('v1.')) throw new Error('Unknown encryption version')
  const b = Buffer.from(value.slice(3), 'base64')
  const d = createDecipheriv('aes-256-gcm', key('ENCRYPTION_KEY'), b.subarray(0, 12))
  d.setAAD(Buffer.from(scope))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}
export const open = (v: string | null, scope: string) => (v === null ? null : decrypt(v, scope))

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
export const keyedHash = (...parts: string[]) => createHmac('sha256', key('HASH_KEY')).update(JSON.stringify(parts)).digest('hex')
export const hmac = (secret: string, body: string) => createHmac('sha256', secret).update(body).digest('hex')
export const newToken = (prefix = '') => prefix + randomBytes(32).toString('base64url')
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, '0')
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>
const COST = { N: 2 ** 16, r: 8, p: 2, maxmem: 256 * 1024 * 1024 }
export async function hashPassword(p: string) {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}.${(await kdf(p.normalize('NFKC'), salt, 32, COST)).toString('base64')}`
}
let dummy: Promise<string> | undefined
/** With no stored hash it still does the work, so response time does not reveal which emails exist. */
export async function verifyPassword(p: string, stored: string | undefined) {
  const [salt, want] = (stored ?? await (dummy ??= hashPassword('no such user'))).split('.')
  const got = await kdf(p.normalize('NFKC'), Buffer.from(salt, 'base64'), 32, COST)
  return timingSafeEqual(got, Buffer.from(want, 'base64')) && stored !== undefined
}

// RFC 6238 authenticator codes
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function newTotpSecret() {
  return [...randomBytes(32)].map(b => B32[b & 31]).join('')
}
/** 10 characters without look-alikes, about 49 bits. */
export const newRecoveryCode = () => { const c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', x = Array.from({ length: 10 }, () => c[randomInt(c.length)]).join(''); return `${x.slice(0, 5)}-${x.slice(5)}` }
export const recoveryHash = (userId: string, code: string) => keyedHash('recovery', userId, code.toUpperCase().replace(/[^A-Z0-9]/g, ''))
export function totpAt(secret: string, step: number) {
  const bits = [...secret].map(c => B32.indexOf(c).toString(2).padStart(5, '0')).join('')
  const k = Buffer.from((bits.match(/.{8}/g) ?? []).map(b => parseInt(b, 2)))
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', k).update(msg).digest()
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
/** Returns the matching time step, or null. Callers store it so a code works only once. */
export function matchTotp(secret: string, code: string, lastStep: number) {
  const now = Math.floor(Date.now() / 30_000)
  for (const s of [now, now - 1, now + 1]) if (s > lastStep && safeEqual(totpAt(secret, s), code)) return s
  return null
}
