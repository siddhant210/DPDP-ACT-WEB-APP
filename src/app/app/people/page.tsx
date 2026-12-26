import Link from 'next/link'
import { can, requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { reveal } from '@/lib/domain/principals'
import { latestNotice, type NoticeContent } from '@/lib/domain/notice'
import { mask } from '@/lib/contact'
import { Form } from '@/components/form'
import { day, Table } from '@/components/ui'
import { findPerson, importPeople } from '../actions'
export const metadata = { title: 'People' }
export default async function P({ searchParams }: { searchParams: Promise<{ show?: string; page?: string }> }) {
  const s = await requireStaff('handle'), q = await searchParams, page = Math.max(1, Math.min(10000, Number(q.page) || 1))
  const filter = q.show === 'guardians' ? `AND guardian_status = 'pending' AND erased_at IS NULL` : q.show === 'erasure' ? 'AND erasure_due_at < now() AND erased_at IS NULL' : ''
  const [rows, notice] = await withOrg(s.orgId, async tx => [await tx.rows(`SELECT *, (SELECT count(*) FROM current_consents c WHERE c.org_id = p.org_id AND c.principal_id = p.id AND c.action = 'granted') AS active FROM principals p WHERE org_id = $1 ${filter} ORDER BY created_at DESC, id LIMIT 51 OFFSET $2`, [s.orgId, (page - 1) * 50]), await latestNotice(tx, s.orgId)] as const)
  const link = (p: number) => `?${new URLSearchParams({ ...(q.show ? { show: q.show } : {}), page: String(p) })}`
  return <><h1>People</h1>
    <div className="card"><Form action={findPerson} submit="Find"><label>Exact email or mobile number<small>Names and contacts are encrypted, so part of a name cannot be searched.</small><input name="contact" required /></label></Form></div>
    <div className="card"><div className="row" style={{ marginBottom: 10 }}><Link href="/app/people">Everyone</Link><Link href="?show=guardians">Guardian checks</Link><Link href="?show=erasure">Ready to erase</Link></div>
      <Table empty="Nobody here yet." head={['Name', 'Contact', 'Type', 'Active consents', 'Added']} rows={rows.slice(0, 50).map(r => { const p = reveal(s.orgId, r); return [<Link key="n" href={`/app/people/${p.id}`}>{p.name ?? 'Erased person'}</Link>, p.contact ? mask(p.contact) : p.guardian ? `Guardian: ${mask(p.guardian.contact)}` : '–', <span key="t" className={`tag ${r.guardian_status === 'pending' ? 'warn' : ''}`}>{r.category}{r.guardian_status === 'pending' ? ', check guardian' : ''}</span>, r.active, day(r.created_at)] })} />
      <div className="row" style={{ marginTop: 10 }}>{page > 1 && <Link href={link(page - 1)}>Newer</Link>}{rows.length > 50 && <Link href={link(page + 1)}>Older</Link>}</div></div>
    {can(s.role, 'manage') && <div className="card"><h2>Tell your existing customers</h2><p>If you collected data before the Act started, section 5(2) asks you to send those people a notice. Paste them here, one per line: <code>Name, email or mobile, your customer number</code></p>
      {notice ? <Form action={importPeople} submit="Add and send notices" clear confirm="This will send a message to every new person in the list. Continue?"><label>People<textarea name="rows" required rows={6} /></label><fieldset style={{ border: 0, padding: 0 }}><legend><b>They already gave consent for</b></legend>{(notice.content as NoticeContent).purposes.filter(p => p.legal_basis === 'consent').map(p => <label className="check" key={p.code}><input type="checkbox" name="codes" value={p.code} />{p.name}</label>)}</fieldset><label className="check"><input type="checkbox" name="attest" required />Everyone here is an adult customer. We hold proof of any consent ticked above.</label></Form> : <p>Publish your notice first.</p>}</div>}</>
}
