'use client'
import { ClipboardCheck, Code, CreditCard, Database, FileText, Handshake, Inbox, LayoutDashboard, ListChecks, Menu, ScrollText, Settings, ShieldAlert, Signature, Truck, Users, UserCog, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Logo } from './logo'

const ICONS: Record<string, typeof Menu> = { '/app': LayoutDashboard, '/app/people': Users, '/app/requests': Inbox, '/app/breaches': ShieldAlert, '/app/purposes': ListChecks, '/app/notice': FileText, '/app/data': Database, '/app/vendors': Truck, '/app/assessments': ClipboardCheck, '/app/audit': ScrollText, '/app/developers': Code, '/app/team': UserCog, '/app/settings': Settings, '/app/billing': CreditCard, '/app/agreements': Signature }
export type Links = [group: string, links: [href: string, name: string][]][]

export function Shell({ app, org, person, groups, children }: { app: string; org: string; person: string; groups: Links; children: React.ReactNode }) {
  const path = usePathname(), [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [path])
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('keydown', esc); document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [open])
  return <div className={`shell ${open ? 'open' : ''}`}>
    <header className="bar noprint"><button className="icon menu" aria-expanded={open} aria-controls="menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}</button><b className="cut">{org}</b>
      <Link className="who-am-i" href="/account" aria-label={`Your account, ${person}`}><span aria-hidden>{[...person][0]?.toUpperCase()}</span></Link></header>
    <div className="veil" onClick={() => setOpen(false)} />
    <nav className="side noprint" id="menu" aria-label="Main"><Link className="home" href="/app"><Logo name={app} /></Link>
      {groups.map(([g, links]) => links.length > 0 && <div key={g} className="set"><small>{g}</small>{links.map(([h, n]) => { const Icon = ICONS[h] ?? Handshake; return <Link key={h} href={h} aria-current={(h === '/app' ? path === h : path.startsWith(h)) ? 'page' : undefined}><Icon size={18} aria-hidden />{n}</Link> })}</div>)}
    </nav>
    <main>{children}</main>
  </div>
}
