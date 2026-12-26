import { z } from 'zod'
import { apiKey, body, findPerson, respond, who } from '@/lib/api'
import { withOrg } from '@/lib/db'
import { UserError } from '@/lib/errors'
import { parseContact } from '@/lib/contact'
import { latestNotice } from '@/lib/domain/notice'
import { recordConsent } from '@/lib/domain/consent'
import { createPrincipal } from '@/lib/domain/principals'
/** Records choices a person made on the business's own screen, after seeing the published notice. Adults only: guardians use the hosted page. */
export const POST = (req: Request) => respond(async () => {
  const k = await apiKey(req)
  const b = z.object({ ...who, name: z.string().trim().min(1).max(120).optional(), adult: z.literal(true).optional(), notice_version: z.string().max(20), language: z.string().max(5).default('en'),
    choices: z.record(z.string().max(60), z.boolean()).refine(c => Object.keys(c).length > 0 && Object.keys(c).length <= 100, 'send at least one choice') }).parse(await body(req))
  return withOrg(k.org_id, async tx => {
    const notice = await latestNotice(tx, k.org_id)
    if (!notice || notice.version !== b.notice_version) throw new UserError(`Show the current notice first. The current version is ${notice?.version ?? 'not published'}.`, 409)
    let p = b.contact || b.principal_id || b.external_ref ? await findPerson(tx, k.org_id, b.principal_id ? { principal_id: b.principal_id } : b.contact ? { contact: b.contact } : b) : undefined
    if (!p) {
      if (!b.contact || !b.name || !b.adult) throw new UserError('For a new person send contact, name and adult: true. For children, use your hosted consent page.')
      p = await createPrincipal(tx, k.org_id, { name: b.name, contact: parseContact(b.contact), verified: false, language: b.language, externalRef: b.external_ref })
    }
    if (p.category !== 'adult') throw new UserError('A guardian must make these choices on your hosted consent page.', 403)
    return { principal_id: p.id, receipt_id: await recordConsent(tx, k.org_id, p.id, notice, b.language, b.choices, { actor: 'principal', source: 'api', identityMethod: 'business_system' }) }
  })
})
/** The current notice, so a business can show it on its own screen. */
export const GET = (req: Request) => respond(async () => {
  const k = await apiKey(req), n = await withOrg(k.org_id, tx => latestNotice(tx, k.org_id))
  if (!n) throw new UserError('No notice is published.', 404)
  return { notice_version: n.version, sha256: n.content_sha256, published_at: n.published_at, notice: n.content }
})
