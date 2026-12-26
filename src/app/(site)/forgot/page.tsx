import { Form } from '@/components/form'
import { forgot } from '../actions'
export default function P() { return <main className="wrap narrow"><div className="card"><h1>Reset your password</h1><Form action={forgot} submit="Send reset link"><label>Email<input name="email" type="email" required /></label></Form></div></main> }
