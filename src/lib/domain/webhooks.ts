import 'server-only'
import { lookup } from 'node:dns'
import { BlockList, isIP } from 'node:net'
import https from 'node:https'
import type { Tx } from '../db'
import { hmac } from '../crypto'
import { UserError } from '../errors'

const blocked = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) blocked.addSubnet(net, bits, 'ipv4')
/** Webhooks must never reach our own network or cloud metadata. Only global unicast IPv6 (2000::/3) is allowed. */
export function isPublicIp(ip: string) {
  if (isIP(ip) === 4) return !blocked.check(ip, 'ipv4')
  return /^[23][0-9a-f]{3}:/i.test(ip) && !/^2002:/i.test(ip) && !/^2001:0{0,4}:/i.test(ip) && !/^2001:db8:/i.test(ip)
}
export function checkWebhookUrl(raw: string) {
  let u: URL
  try { u = new URL(raw) } catch { throw new UserError('Enter a full https:// address.') }
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) throw new UserError('Webhooks must use https on the normal port, without a password in the address.')
  if (isIP(host) ? !isPublicIp(host) : !host.includes('.')) throw new UserError('That address is not on the public internet.')
  return u.toString()
}

export async function emitWebhook(tx: Tx, orgId: string, event: string, data: object) {
  await tx.rows(`INSERT INTO webhook_deliveries (org_id, webhook_id, event, payload)
    SELECT org_id, id, $2, $3 FROM webhooks WHERE org_id = $1 AND active`, [orgId, event, data])
}

export function postWebhook(url: string, secret: string, id: string, event: string, data: unknown) {
  const target = new URL(checkWebhookUrl(url))
  const ts = String(Math.floor(Date.now() / 1000))
  const body = JSON.stringify({ id, event, data })
  return new Promise<void>((resolve, reject) => {
    const req = https.request(target, {
      method: 'POST', timeout: 10_000, agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-timestamp': ts, 'x-signature': 'sha256=' + hmac(secret, `${ts}.${body}`) },
      // Checking inside lookup means the address we verify is the address we connect to.
      lookup: (host, opts, cb) => lookup(host, { ...opts, all: true }, (err, list) => {
        if (err) return cb(err, '', 0)
        if (!list.length || list.some(a => !isPublicIp(a.address))) return cb(new Error('Address is not public'), '', 0)
        if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, l: typeof list) => void)(null, list)
        else cb(null, list[0].address, list[0].family)
      }),
    }, res => {
      res.resume()
      const ok = res.statusCode! >= 200 && res.statusCode! < 300 // redirects are not followed
      ok ? resolve() : reject(new Error(`Answered ${res.statusCode}`))
    })
    req.on('timeout', () => req.destroy(new Error('Timed out')))
    req.on('error', reject)
    req.end(body)
  })
}
