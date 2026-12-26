import Link from 'next/link'
import { can, requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { boardDeadline } from '@/lib/domain/breach'
import { Due, Table, when } from '@/components/ui'
import { BreachForm } from './fields'
export const metadata = { title: 'Breaches' }
export default async function P() {
  const s = await requireStaff(), rows = await withOrg(s.orgId, tx => tx.rows('SELECT * FROM breaches WHERE org_id = $1 ORDER BY closed_at IS NOT NULL, aware_at DESC', [s.orgId]))
  return <><h1>Personal data breaches</h1><p>Tell the Board and affected people without delay. The detailed report to the Board is due within 72 hours. You may also need to tell CERT-In or your sector regulator.</p>
    <div className="card"><Table empty="No breaches recorded." head={['Reference', 'Title', 'Aware', 'Detailed report']} rows={rows.map(b => [<Link key="r" href={`/app/breaches/${b.id}`}>{b.ref}</Link>, b.title, when(b.aware_at), <Due key="d" at={boardDeadline(b)} done={!!b.board_detailed_at} />])} /></div>
    {can(s.role, 'manage') && <div className="card"><h2>Record a breach</h2><BreachForm /></div>}</>
}
