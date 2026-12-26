'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
export function Nav({ links }: { links: [string, string][] }) {
  const path = usePathname()
  return <nav className="side noprint" aria-label="Main">{links.map(([h, n]) => <Link key={h} href={h} aria-current={(h === '/app' ? path === h : path.startsWith(h)) ? 'page' : undefined}>{n}</Link>)}</nav>
}
