import { z } from 'zod'
import { apiKey, body, respond } from '@/lib/api'
import { withOrg } from '@/lib/db'
import { setGuardian } from '@/lib/domain/principals'
/** Records the result of a guardian check done by your own system or a verification service. */
export const POST = (req: Request) => respond(async () => {
  const k = await apiKey(req)
  const b = z.object({ principal_id: z.uuid(), result: z.enum(['verified', 'rejected']), method: z.enum(['digilocker_token', 'verification_service', 'existing_verified_record']), reference: z.string().trim().max(200).refine(r => !/\b\d{4}\s?\d{4}\s?\d{4}\b/.test(r), 'must not be an Aadhaar number').default('') }).parse(await body(req))
  await withOrg(k.org_id, tx => setGuardian(tx, k.org_id, b.principal_id, b.result, b.method, b.reference, { type: 'api', id: k.id }))
  return { principal_id: b.principal_id, status: b.result }
})
