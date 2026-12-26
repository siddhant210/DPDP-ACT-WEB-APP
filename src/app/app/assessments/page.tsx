import Link from 'next/link'
import { can, requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { SAFEGUARDS } from '@/lib/templates'
import { Form } from '@/components/form'
import { day, Table } from '@/components/ui'
import { newAssessment, saveSafeguards } from '../actions'
export const metadata = { title: 'Assessments' }
export default async function P() {
  const s = await requireStaff(), edit = can(s.role, 'manage')
  const [as, sg] = await withOrg(s.orgId, async tx => [await tx.rows('SELECT * FROM assessments WHERE org_id = $1 ORDER BY created_at DESC', [s.orgId]), await tx.rows('SELECT * FROM safeguards WHERE org_id = $1', [s.orgId])])
  const m = new Map(sg.map(x => [x.code, x]))
  return <><h1>Assessments</h1>{s.org.is_significant && <p className="msg warn">As a Significant Data Fiduciary you need a yearly impact assessment and an audit by an independent data auditor.</p>}
    <div className="card"><Table empty="None yet." head={['Title', 'Kind', 'Risk', 'Status', 'Next due']} rows={as.map(a => [<Link key="t" href={`/app/assessments/${a.id}`}>{a.title}</Link>, a.kind === 'dpia' ? 'Impact assessment' : 'Data audit', a.risk, a.status, day(a.next_due_on)])} />{edit && <><hr /><Form action={newAssessment} submit="Start"><div className="grid"><label>Title<input name="title" required maxLength={200} /></label><label>Kind<select name="kind"><option value="dpia">Impact assessment (DPIA)</option><option value="audit">Data audit</option></select></label></div></Form></>}</div>
    <div className="card"><h2>Security checklist</h2><p>Failing to take reasonable security safeguards has the highest penalty in the Act, up to ₹250 crore.</p><Form action={saveSafeguards} submit="Save checklist">{SAFEGUARDS.map(([c, t, law]) => <div className="purpose" key={c}><b>{t}</b> <small>{law}</small><div className="grid"><label>In place?<select name={`v_${c}`} defaultValue={m.get(c)?.status ?? 'no'} disabled={!edit}><option value="no">No</option><option value="partial">Partly</option><option value="yes">Yes</option></select></label><label>Proof<input name={`e_${c}`} defaultValue={m.get(c)?.evidence} maxLength={500} disabled={!edit} /></label></div></div>)}</Form></div></>
}
