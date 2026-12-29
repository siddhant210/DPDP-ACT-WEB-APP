import 'server-only'
import nodemailer, { type Transporter } from 'nodemailer'
import { APP_NAME, APP_URL, MESSAGE_MODE } from './config'
import { encrypt } from './crypto'
import type { Tx } from './db'

export interface Message { channel: 'email' | 'mobile'; to: string; subject: string; text: string }

let mailer: Transporter | undefined
export async function deliver(m: Message) {
  if (MESSAGE_MODE === 'log') {
    console.log(`[message] ${JSON.stringify(m)}`)
    return
  }
  if (m.channel === 'email') {
    mailer ??= nodemailer.createTransport(process.env.SMTP_URL!)
    await mailer.sendMail({ from: process.env.MAIL_FROM, to: { name: '', address: m.to }, subject: m.subject, text: m.text })
    return
  }
  // SMS goes to an HTTPS adapter for your provider (for example MSG91). India requires DLT-registered templates.
  const url = process.env.SMS_GATEWAY_URL
  if (!url) throw new Error('SMS is not configured')
  const r = await fetch(url, {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.SMS_GATEWAY_TOKEN ?? ''}` },
    body: JSON.stringify({ to: m.to, sender: APP_NAME, text: m.text }),
  })
  if (!r.ok) throw new Error(`SMS gateway answered ${r.status}`)
}
export const smsEnabled = () => MESSAGE_MODE === 'log' || !!process.env.SMS_GATEWAY_URL

export async function queueMessage(tx: Tx, orgId: string, principalId: string | null, kind: string, m: Message) {
  await tx.rows('INSERT INTO messages (org_id, principal_id, kind, payload_enc) VALUES ($1,$2,$3,$4)',
    [orgId, principalId, kind, encrypt(JSON.stringify(m), orgId)])
}

/** Someone logged in without the phone. The owner of the account should know at once. */
export const tellRecoveryUsed = (to: string) => deliver({ channel: 'email', to, subject: `A recovery code was used on your ${APP_NAME} account`, text: `Someone logged in with your password and a recovery code. If this was not you, change your password now: ${APP_URL}/forgot` }).catch(() => {})
