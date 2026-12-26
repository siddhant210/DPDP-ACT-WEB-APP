import { z } from 'zod'
import { apiKey, body, findPerson, respond, who } from '@/lib/api'
import { withOrg } from '@/lib/db'
import { UserError } from '@/lib/errors'
import { withdrawConsent } from '@/lib/domain/consent'
export const POST = (req: Request) => respond(async () => {
  const k = await apiKey(req), b = z.object({ ...who, purposes: z.union([z.literal('all'), z.array(z.string().max(60)).min(1).max(100)]) }).parse(await body(req))
  return withOrg(k.org_id, async tx => {
    const p = await findPerson(tx, k.org_id, b)
    if (!p) throw new UserError('Person not found.', 404)
    return { principal_id: p.id, receipt_id: await withdrawConsent(tx, k.org_id, p.id, b.purposes, { actor: 'principal', source: 'api', identityMethod: 'business_system' }) }
  })
})
