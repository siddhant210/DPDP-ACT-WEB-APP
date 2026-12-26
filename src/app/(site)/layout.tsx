import Link from 'next/link'
import { APP_NAME, COMPANY } from '@/lib/config'
export default function Site({ children }: { children: React.ReactNode }) {
  return <>
    <header className="top"><div className="in"><Link href="/" style={{ textDecoration: 'none', fontWeight: 700 }}>{APP_NAME}</Link><span className="row"><Link href="/login">Log in</Link><Link href="/signup">Start free</Link></span></div></header>
    {children}
    <footer className="wrap"><small><Link href="/legal/terms">Terms</Link> · <Link href="/legal/dpa">Data Processing Agreement</Link> · <Link href="/legal/privacy">Privacy</Link> · <Link href="/legal/subprocessors">Sub-processors</Link><br />{COMPANY.name} This software helps with compliance. It is not legal advice and does not guarantee compliance.</small></footer>
  </>
}
