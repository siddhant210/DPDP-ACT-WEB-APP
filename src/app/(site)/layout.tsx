import Link from 'next/link'
import { Logo } from '@/components/logo'
import { currentSession } from '@/lib/auth'
import { APP_NAME, COMPANY } from '@/lib/config'
export default async function Site({ children }: { children: React.ReactNode }) {
  const s = await currentSession()
  return <>
    <header className="site"><div className="in"><Link href="/" aria-label={`${APP_NAME}, home`}><Logo name={APP_NAME} /></Link><nav className="row" aria-label="Main">{s ? <><Link href="/account">Account</Link><Link className="btn small" href="/app">Workspace</Link></> : <><Link href="/login">Log in</Link><Link className="btn small" href="/signup">Start free</Link></>}</nav></div></header>
    {children}
    <footer className="foot"><div className="in"><p className="row"><Link href="/legal/terms">Terms</Link><Link href="/legal/dpa">Data Processing Agreement</Link><Link href="/legal/privacy">Privacy</Link><Link href="/legal/subprocessors">Sub-processors</Link></p>{COMPANY.name && <p>© {COMPANY.name}</p>}<small>This software helps with compliance. It is not legal advice and does not guarantee compliance.</small></div></footer>
  </>
}
