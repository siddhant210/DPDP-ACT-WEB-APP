import Link from 'next/link'
import { requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { KINDS, type Kind } from '@/lib/domain/requests'
import { day, Due, Table } from '@/components/ui'
export const metadata = { title: 'Requests' }
export default async function P() {
  const s = await requireStaff('handle')
  const rows = await withOrg(s.orgId, tx => tx.rows('SELECT * FROM requests WHERE org_id = $1 ORDER BY closed_at IS NOT NULL, CASE WHEN closed_at IS NULL THEN due_at END, closed_at DESC LIMIT 300', [s.orgId]))
  return <><h1>Requests and grievances</h1><div className="card"><Table empty="No requests yet." head={['Reference', 'Kind', 'Received', 'Due', 'Status']} rows={rows.map(r => [<Link key="r" href={`/app/requests/${r.id}`}>{r.ref}</Link>, KINDS[r.kind as Kind], day(r.created_at), <Due key="d" at={r.due_at} done={!!r.closed_at} />, r.status.replace('_', ' ')])} /></div></>
}
