import { redirect } from 'next/navigation'
import { can, requireStaff } from '@/lib/auth'
import { hasAccepted } from '@/lib/legal'
import { APP_NAME } from '@/lib/config'
import { Shell, type Links } from '@/components/nav'

export default async function Layout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff()
  if (!await hasAccepted(s.orgId)) redirect('/agree')
  const handle = can(s.role, 'handle'), admin = can(s.role, 'admin')
  const groups: Links = [
    ['Daily work', [['/app', 'Overview'], ...(handle ? [['/app/people', 'People'], ['/app/requests', 'Requests']] as [string, string][] : []), ['/app/breaches', 'Breaches']]],
    ['Your setup', [['/app/purposes', 'Purposes'], ['/app/notice', 'Notice'], ['/app/data', 'Data map'], ['/app/vendors', 'Vendors']]],
    ['Proof', [['/app/assessments', 'Assessments'], ['/app/audit', 'Audit log'], ['/app/agreements', 'Agreements']]],
    ['Organisation', [...(admin ? [['/app/settings', 'Settings'], ['/app/team', 'Team'], ['/app/developers', 'Developers']] as [string, string][] : []), ...(can(s.role, 'own') ? [['/app/billing', 'Billing']] as [string, string][] : [])]],
  ]
  return <Shell app={APP_NAME} org={s.org.name} person={s.name} groups={groups}>{children}</Shell>
}
