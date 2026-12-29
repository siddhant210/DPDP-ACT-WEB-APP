import Link from 'next/link'
import { redirect } from 'next/navigation'
import { can, requireStaff } from '@/lib/auth'
import { hasAccepted } from '@/lib/legal'
import { APP_NAME } from '@/lib/config'
import { Nav } from '@/components/nav'

export default async function Layout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff()
  if (!await hasAccepted(s.orgId)) redirect('/agree')
  const links: [string, string][] = [['/app', 'Overview'], ['/app/purposes', 'Purposes'], ['/app/notice', 'Notice'], ['/app/data', 'Data map'], ...(can(s.role, 'handle') ? [['/app/people', 'People'], ['/app/requests', 'Requests']] as [string, string][] : []), ['/app/breaches', 'Breaches'], ['/app/vendors', 'Vendors'], ['/app/assessments', 'Assessments'], ['/app/audit', 'Audit log'],
    ...(can(s.role, 'admin') ? [['/app/developers', 'Developers'], ['/app/team', 'Team'], ['/app/settings', 'Settings']] as [string, string][] : []), ...(can(s.role, 'own') ? [['/app/billing', 'Billing']] as [string, string][] : []), ['/app/agreements', 'Agreements']]
  return <><header className="top"><div className="in"><Link href="/app" style={{ textDecoration: 'none' }}><b>{APP_NAME}</b> · {s.org.name}</Link><Link href="/account">{s.name}</Link></div></header>
    <div className="shell"><Nav links={links} /><main>{children}</main></div></>
}
