import Link from 'next/link'
import { LoginForm } from '@/components/form'
import { login } from '../actions'
export const metadata = { title: 'Log in' }
export default function P() { return <main className="wrap narrow"><div className="card"><h1>Log in</h1><LoginForm action={login} /><p style={{ marginTop: 14 }}><Link href="/forgot">Forgot password?</Link> · <Link href="/signup">Create an account</Link></p></div></main> }
