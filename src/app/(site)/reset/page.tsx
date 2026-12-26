import { Form } from '@/components/form'
import { reset } from '../actions'
export default async function P({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token = '' } = await searchParams; return <main className="wrap narrow"><div className="card"><h1>Choose a new password</h1><Form action={reset} submit="Save password" hidden={{ token }}><label>New password<small>At least 12 characters</small><input name="password" type="password" autoComplete="new-password" minLength={12} required /></label></Form></div></main> }
