import Link from 'next/link'
import { Form } from '@/components/form'
import { Password } from '@/components/password'
import { signup } from '../actions'
import { OrgFields } from '../org-fields'
export const metadata = { title: 'Create an account' }
export default function P() {
  return <main className="wrap" style={{ maxWidth: 680 }}><div className="card"><h1>Create your account</h1><p className="muted">Free for 14 days. No card needed.</p><Form action={signup} submit="Create account">
    <h2>You</h2><div className="grid"><label>Your name<input name="name" autoComplete="name" required maxLength={100} /></label><label>Work email<input name="email" type="email" autoComplete="email" required /></label></div><Password isNew />
    <h2>Your business</h2><OrgFields /></Form></div><p className="under">Already have an account? <Link href="/login">Log in</Link></p></main>
}
