import 'server-only'
import { revalidatePath } from 'next/cache'
import { unstable_rethrow } from 'next/navigation'
import { z } from 'zod'
import { UserError } from './errors'
import { requireStaff, type Ability, type Staff } from './auth'
import type { Result } from '@/components/form'

export async function guard(fn: () => Promise<Result>): Promise<Result> {
  try { return await fn() } catch (e) {
    unstable_rethrow(e)
    if (e instanceof UserError) return { error: e.message }
    if (e instanceof z.ZodError) { const i = e.issues[0]; return { error: `${String(i.path[0] ?? 'Form').replaceAll('_', ' ')}: ${i.message}` } }
    console.error('action failed', e instanceof Error ? e.stack : e)
    return { error: 'Something went wrong. Nothing was saved. Please try again.' }
  }
}
/** Wraps a staff action: checks login and role on the server every time. */
export const staffAction = (ability: Ability, fn: (s: Staff, form: FormData) => Promise<Result>) =>
  async (_: Result, form: FormData): Promise<Result> => guard(async () => {
    const out = await fn(await requireStaff(ability), form)
    revalidatePath('/', 'layout')
    return out
  })
export const read = <T extends z.ZodRawShape>(shape: T, form: FormData) => z.object(shape).parse(Object.fromEntries(form))
export const text = (max = 200) => z.string().trim().min(1, 'is required').max(max)
export const optional = (max = 200) => z.string().trim().max(max).default('')
export const tick = z.string().optional().transform(v => v === 'on')
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254))
export const password = z.string().min(12, 'use at least 12 characters').max(200)
