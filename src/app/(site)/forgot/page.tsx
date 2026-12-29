import Link from 'next/link'
import { Form } from '@/components/form'
import { forgot } from '../actions'
export const metadata = { title: 'Forgot password' }
export default function P() { return <main className="wrap narrow"><div className="card"><h1>Forgot your password?</h1><p className="muted">Type your email. We will send a link to choose a new password. It works for 1 hour.</p><Form action={forgot} submit="Send reset link"><label>Email<input name="email" type="email" autoComplete="username" required /></label></Form></div><p className="under"><Link href="/login">Back to log in</Link></p></main> }
