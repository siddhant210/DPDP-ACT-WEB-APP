import Link from 'next/link'
import { LoginForm } from '@/components/login'
import { login } from '../actions'
export const metadata = { title: 'Log in' }
export default async function P({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  return <main className="wrap narrow"><div className="card"><h1>Log in</h1>{(await searchParams).done === 'reset' && <p className="msg good" role="status">Your password is changed. Log in with the new one.</p>}<LoginForm action={login} /></div><p className="under">New here? <Link href="/signup">Create an account</Link></p></main>
}
