import { z } from 'zod'
import { apiKey, body, findPerson, respond, who } from '@/lib/api'
import { withOrg } from '@/lib/db'
import { mayProcess } from '@/lib/domain/consent'
export const POST = (req: Request) => respond(async () => {
  const k = await apiKey(req), b = z.object({ ...who, purpose: z.string().max(60) }).parse(await body(req))
  return withOrg(k.org_id, async tx => mayProcess(tx, k.org_id, await findPerson(tx, k.org_id, b), b.purpose))
})
