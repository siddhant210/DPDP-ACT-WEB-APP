import { Form } from '@/components/form'
import { signup } from '../actions'
import { OrgFields } from '../org-fields'
export const metadata = { title: 'Create an account' }
export default function P() { return <main className="wrap narrow"><div className="card"><h1>Create your account</h1><Form action={signup} submit="Create account"><label>Your name<input name="name" autoComplete="name" required maxLength={100} /></label><label>Work email<input name="email" type="email" autoComplete="email" required /></label><label>Password<small>At least 12 characters</small><input name="password" type="password" autoComplete="new-password" minLength={12} required /></label><OrgFields /></Form></div></main> }
