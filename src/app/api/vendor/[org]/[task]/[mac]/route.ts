import { z } from 'zod'
import { respond } from '@/lib/api'
import { UserError } from '@/lib/errors'
import { confirmBySystem } from '@/lib/domain/vendors'
/** A vendor's system calls the confirm_url it received, after the work is finished. */
export const POST = (_: Request, { params }: { params: Promise<{ org: string; task: string; mac: string }> }) => respond(async () => {
  const p = z.object({ org: z.uuid(), task: z.uuid(), mac: z.string().length(64) }).safeParse(await params)
  if (!p.success) throw new UserError('Not found.', 404)
  await confirmBySystem(p.data.org, p.data.task, p.data.mac)
  return { confirmed: true }
})
