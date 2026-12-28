'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { withOrg } from '@/lib/db'
import { clientIp, rateLimit } from '@/lib/http'
import { guard, read, text } from '@/lib/action'
import { UserError } from '@/lib/errors'
import { confirmTasks, vendorFromLink } from '@/lib/domain/vendors'
import type { Result } from '@/components/form'
export async function confirmFromLink(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const f = read({ org: z.uuid(), vendor: z.uuid(), exp: z.coerce.number(), mac: text(64), tasks: z.string().max(20_000).transform(t => z.array(z.uuid()).max(500).parse(t.split(','))) }, form)
    await rateLimit('vendor-page', await clientIp(), 300, 3600)
    // Only the tasks that were on the page are confirmed, not ones that arrived since.
    const n = await withOrg(f.org, async tx => {
      if (!await vendorFromLink(tx, f.org, f.vendor, f.exp, f.mac)) throw new UserError('This link has expired. Use the newest email.')
      return confirmTasks(tx, f.org, f.vendor, f.tasks, { type: 'system', id: `vendor:${f.vendor}` }, 'link')
    })
    revalidatePath(`/v/${f.org}/${f.vendor}/${f.exp}/${f.mac}`)
    return { ok: `${n} confirmed. Thank you.` }
  })
}
