'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requirePlatformAdmin } from '@/lib/auth'
import { audit, control, withOrg } from '@/lib/db'
import { guard, read, tick } from '@/lib/action'
import type { Result } from '@/components/form'
export async function setPlan(_: Result, form: FormData): Promise<Result> {
  return guard(async () => {
    const s = await requirePlatformAdmin(), f = read({ org: z.uuid(), plan: z.enum(['trial', 'starter', 'growth', 'enterprise']), until: z.iso.date(), suspended: tick }, form)
    await control.rows('UPDATE organisations SET plan = $2, plan_expires_at = $3, suspended_at = CASE WHEN $4 THEN coalesce(suspended_at, now()) END WHERE id = $1', [f.org, f.plan, f.until, f.suspended])
    await withOrg(f.org, tx => audit(tx, f.org, { type: 'system', id: `platform:${s.userId}` }, 'platform.plan_changed', `organisation:${f.org}`, { plan: f.plan, until: f.until, suspended: f.suspended }))
    revalidatePath('/platform')
    return { ok: 'Saved.' }
  })
}
