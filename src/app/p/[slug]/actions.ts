'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { audit, withOrg, type Row, type Tx } from '@/lib/db'
import { encrypt, keyedHash, newOtp, newToken, safeEqual, sha256 } from '@/lib/crypto'
import { parseContact } from '@/lib/contact'
import { ageOf, plausibleBirth } from '@/lib/age'
import { emitWebhook } from '@/lib/domain/webhooks'
import { clientIp, flag, flagged, rateLimit } from '@/lib/http'
import { deliver, smsEnabled } from '@/lib/messages'
import { guard, read, text, optional } from '@/lib/action'
import { UserError } from '@/lib/errors'
import { peopleOf, portalOrg, portalToken, setPortalCookie, visitor, type Visitor } from '@/lib/portal'
import { contactHash, createDependent, createPrincipal, touch } from '@/lib/domain/principals'
import { latestNotice, type NoticeContent } from '@/lib/domain/notice'
import { recordConsent, withdrawConsent, type How } from '@/lib/domain/consent'
import { openRequest } from '@/lib/domain/requests'
import type { Result } from '@/components/form'

export async function sendCode(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const f = read({ slug: text(60), contact: text(254), lang: text(5) }, form)
    const org = await portalOrg(f.slug), c = parseContact(f.contact), hash = contactHash(org.id, c)
    if (c.kind === 'mobile' && !smsEnabled()) throw new UserError('Please use your email address. SMS is not available yet.')
    await rateLimit('otp-ip', await clientIp(), 40, 3600)
    await rateLimit('otp', hash, 5, 3600)
    if (c.kind === 'mobile') await rateLimit('otp-sms-org', org.id, 1000, 86400) // limits SMS cost abuse
    const code = newOtp()
    const row = (await withOrg(org.id, tx => tx.one(`INSERT INTO principal_otps (org_id, contact_hash, code_hash, expires_at) VALUES ($1,$2,'',now() + interval '10 minutes') RETURNING id`, [org.id, hash])))!
    await withOrg(org.id, tx => tx.rows('UPDATE principal_otps SET code_hash = $3 WHERE org_id = $1 AND id = $2', [org.id, row.id, keyedHash('otp', row.id, code)]))
    await deliver({ channel: c.kind, to: c.value, subject: `${code} is your code for ${org.name}`, text: `${code} is your code to manage your personal data with ${org.name}. It works for 10 minutes. Do not share it.` })
    redirect(`/p/${org.slug}?lang=${encodeURIComponent(f.lang)}&to=${encodeURIComponent(encrypt(c.value, org.id))}#code`)
  })
}

export async function checkCode(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const f = read({ slug: text(60), to: text(1000), code: text(10), lang: text(5) }, form)
    const org = await portalOrg(f.slug)
    let c
    try { c = parseContact((await import('@/lib/crypto')).decrypt(f.to, org.id)) } catch { throw new UserError('Please ask for a new code.') }
    const hash = contactHash(org.id, c)
    await rateLimit('otp-check', hash, 20, 3600)
    // Count the attempt in its own transaction, before checking, so guesses cannot run in parallel.
    const otp = await withOrg(org.id, tx => tx.one(`UPDATE principal_otps SET attempts = attempts + 1 WHERE id = (SELECT id FROM principal_otps WHERE org_id = $1 AND contact_hash = $2 ORDER BY created_at DESC LIMIT 1)
      AND used_at IS NULL AND expires_at > now() AND attempts < 5 RETURNING *`, [org.id, hash]))
    if (!otp || !safeEqual(otp.code_hash, keyedHash('otp', otp.id, f.code.replace(/\s/g, '')))) throw new UserError('That code is wrong or has expired.')
    const token = newToken()
    await withOrg(org.id, async tx => {
      if (!await tx.one('UPDATE principal_otps SET used_at = now() WHERE org_id = $1 AND id = $2 AND used_at IS NULL RETURNING id', [org.id, otp.id])) throw new UserError('That code was already used.')
      await tx.rows(`INSERT INTO principal_sessions (token_hash, org_id, contact_enc, contact_hash, contact_kind, expires_at) VALUES ($1,$2,$3,$4,$5, now() + interval '1 hour')`, [sha256(token), org.id, encrypt(c.value, org.id), hash, c.kind])
      await tx.rows('UPDATE principals SET contact_verified_at = coalesce(contact_verified_at, now()) WHERE org_id = $1 AND contact_hash = $2', [org.id, hash])
      for (const p of await peopleOf(tx, org.id, { contact: c, hash })) await touch(tx, org.id, p.id)
    })
    await setPortalCookie(org, token)
    redirect(`/p/${org.slug}?lang=${encodeURIComponent(f.lang)}`)
  })
}

const signedIn = (fn: (org: Row, v: Visitor, form: FormData) => Promise<Result>) => async (_: Result, form: FormData): Promise<Result> => guard(async () => {
  const org = await portalOrg(read({ slug: text(60) }, form).slug), v = await visitor(org)
  if (!v) throw new UserError('Your session has ended. Please ask for a new code.')
  const out = await fn(org, v, form)
  revalidatePath(`/p/${org.slug}`)
  return out
})
async function pick(tx: Tx, orgId: string, v: Visitor, id: string) {
  const p = (await peopleOf(tx, orgId, v)).find(x => x.id === id)
  if (!p) throw new UserError('Person not found.')
  return { p, how: { actor: p.contact_hash === v.hash ? 'principal' : 'guardian', source: 'portal', identityMethod: `otp_${v.contact.kind}` } as How }
}

export const savePerson = signedIn(async (org, v, form) => {
  const f = read({ notice: z.uuid(), lang: text(5), person: z.uuid().optional(), who: z.enum(['adult', 'child', 'disability']).default('adult'), name: optional(120), person_name: optional(120), relationship: optional(60), declare: z.string().optional(), birth: z.union([z.literal(''), z.iso.date()]).default('') }, form)
  const underage = `underage:${v.hash}`
  if (!f.person && org.age_check && f.who !== 'disability') {
    if (!f.birth || !plausibleBirth(f.birth)) throw new UserError('Enter a correct date of birth.')
    const child = ageOf(f.birth) < 18
    // After saying they are under 18, a visitor cannot simply try again as an adult or as their own parent.
    if (await flagged(underage)) throw new UserError('A parent or guardian must do this with their own email or mobile number.')
    if (f.who === 'adult' && child) { await flag(underage, 3600); throw new UserError(org.allow_children ? 'You are under 18. A parent or guardian must do this with their own email or mobile number.' : 'This organisation does not collect data about people under 18.') }
    if (f.who === 'child' && !child) throw new UserError('This person is 18 or older, so they must give their own consent.')
  }
  const out = await withOrg(org.id, async tx => {
    const notice = await latestNotice(tx, org.id)
    if (!notice || notice.id !== f.notice) throw new UserError('The notice has just changed. Please reload the page and read it again.')
    let id = f.person
    if (!id) {
      if (!f.name) throw new UserError('Enter your full name.')
      if (f.who === 'adult') {
        if ((await peopleOf(tx, org.id, v)).some(p => p.contact_hash === v.hash)) throw new UserError('You already have a record here. Choose your name above.')
        id = (await createPrincipal(tx, org.id, { name: f.name, contact: v.contact, verified: true, language: f.lang })).id as string
      } else {
        if (f.who === 'child' && !org.allow_children) throw new UserError('This organisation does not collect data about children.')
        if (!f.person_name || !f.relationship || f.declare !== 'on') throw new UserError('Fill in the person’s name and your relationship, and confirm that you are the guardian.')
        id = (await createDependent(tx, org.id, { name: f.person_name, category: f.who, language: f.lang, guardian: { name: f.name, relationship: f.relationship, contact: v.contact }, birth: f.who === 'child' && org.age_check ? f.birth : null })).id as string
        await emitWebhook(tx, org.id, 'guardian.pending', { principal_id: id, category: f.who })
      }
      await audit(tx, org.id, { type: f.who === 'adult' ? 'principal' : 'guardian', id }, 'principal.created', `principal:${id}`, { category: f.who })
    }
    const { p, how } = await pick(tx, org.id, v, id)
    const content = notice.content as NoticeContent
    const choices = Object.fromEntries(content.purposes.filter(x => x.legal_basis === 'consent' && !(p.category === 'child' && x.tracking_or_ads)).map(x => [x.code, form.get(`p_${x.code}`) === 'on']))
    return { id, receipt: await recordConsent(tx, org.id, id, notice, f.lang, choices, how) }
  })
  redirect(`/p/${org.slug}?lang=${encodeURIComponent(f.lang)}&for=${out.id}${out.receipt ? `&receipt=${out.receipt}` : ''}#done`)
})
export const withdrawAll = signedIn(async (org, v, form) => {
  const f = read({ person: z.uuid(), lang: text(5) }, form)
  const r = await withOrg(org.id, async tx => withdrawConsent(tx, org.id, f.person, 'all', (await pick(tx, org.id, v, f.person)).how))
  redirect(`/p/${org.slug}?lang=${encodeURIComponent(f.lang)}&for=${f.person}${r ? `&receipt=${r}` : ''}#done`)
})
export const newRequest = signedIn(async (org, v, form) => {
  const f = read({ person: z.uuid(), kind: z.enum(['access', 'correction', 'erasure', 'nomination', 'grievance']), details: optional(4000), nominee_name: optional(120), nominee_contact: optional(254), nominee_relationship: optional(60) }, form)
  const ref = await withOrg(org.id, async tx => {
    const { p, how } = await pick(tx, org.id, v, f.person)
    const actor = { type: how.actor as 'principal' | 'guardian', id: p.id }
    if ((f.kind === 'correction' || f.kind === 'grievance') && f.details.length < 5) throw new UserError('Please write a few words about what is wrong.')
    let details: object = { text: f.details }
    if (f.kind === 'nomination') {
      if (!f.nominee_name) throw new UserError('Enter the nominee’s name.')
      const nominee = { name: f.nominee_name, contact: parseContact(f.nominee_contact).value, relationship: f.nominee_relationship }
      await tx.rows('UPDATE principals SET nominee_enc = $3 WHERE org_id = $1 AND id = $2', [org.id, p.id, encrypt(JSON.stringify(nominee), org.id)])
      details = { text: `Nominee recorded: ${nominee.name}, ${nominee.contact} ${nominee.relationship}` }
    }
    return (await openRequest(tx, org.id, p.id, f.kind, details, actor)).ref
  })
  return { ok: `✓ ${ref}` }
})
export const leave = signedIn(async org => {
  const t = await portalToken(org)
  if (t) await withOrg(org.id, tx => tx.rows('DELETE FROM principal_sessions WHERE org_id = $1 AND token_hash = $2', [org.id, sha256(t)]))
  redirect(`/p/${org.slug}`)
})
