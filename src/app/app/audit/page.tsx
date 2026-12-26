import { can, requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { Table, when } from '@/components/ui'
export const metadata = { title: 'Audit log' }
export default async function P({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const s = await requireStaff(), before = Number((await searchParams).before) || Number.MAX_SAFE_INTEGER
  const rows = await withOrg(s.orgId, tx => tx.rows('SELECT * FROM audit_log WHERE org_id = $1 AND seq < $2 ORDER BY seq DESC LIMIT 100', [s.orgId, before]))
  const problems = await withOrg(s.orgId, tx => tx.rows('SELECT problem FROM verify_history($1) LIMIT 20', [s.orgId])).catch(() => null)
  return <><h1>Audit log</h1>{!problems ? <p className="msg warn">The full check could not finish in time. Run it from the command line: npm run verify</p> : problems.length ? <div className="msg bad"><b>The history was changed outside this app.</b><ul>{problems.map(p => <li key={p.problem}>{p.problem}</li>)}</ul></div> : <p className="msg good">History checked just now. Every entry is linked and unchanged.</p>}
    {rows[0] && before === Number.MAX_SAFE_INTEGER && <p><small>Latest fingerprint, entry {rows[0].seq}: <code>{rows[0].hash}</code>. Save it outside this system from time to time. It proves the history up to this point.</small></p>}
    {can(s.role, 'manage') && <p className="row"><a className="btn plain" href="/app/export/audit">Export audit log</a><a className="btn plain" href="/app/export/consents">Export consent proof</a></p>}
    <div className="card"><Table empty="Nothing yet." head={['#', 'When', 'Who', 'Action', 'About']} rows={rows.map(r => [r.seq, when(r.at), <small key="w">{r.actor_type} {r.actor_id.slice(0, 8)}</small>, r.action, <small key="s">{r.subject.replace(/([0-9a-f]{8})-[0-9a-f-]{27}/, '$1')}</small>])} />{rows.length === 100 && <p><a href={`?before=${rows.at(-1)!.seq}`}>Older</a></p>}</div></>
}
