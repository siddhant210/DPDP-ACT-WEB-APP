import { notFound } from 'next/navigation'
import { z } from 'zod'
import { requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { AUDIT_QUESTIONS, DPIA_QUESTIONS } from '@/lib/templates'
import { Form, PrintButton } from '@/components/form'
import { when } from '@/components/ui'
import { saveAssessment } from '../../actions'
export default async function P({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff(), { id } = await params
  const a = z.uuid().safeParse(id).success ? await withOrg(s.orgId, tx => tx.one('SELECT * FROM assessments WHERE org_id = $1 AND id = $2', [s.orgId, id])) : null
  if (!a) notFound()
  const qs = a.kind === 'dpia' ? DPIA_QUESTIONS : AUDIT_QUESTIONS
  if (a.status === 'completed') return <div className="card"><h1>{a.title}</h1><p>{s.org.legal_name}. Completed {when(a.completed_at)} by {a.assessor}. Risk: {a.risk}.</p>{qs.map(([k, q]) => <div key={k}><h3>{q}</h3><pre>{a.answers[k]}</pre></div>)}<PrintButton label="Print or save as PDF" /></div>
  return <><h1>{a.title}</h1><div className="card"><Form action={saveAssessment} submit="Save" hidden={{ id }}>{qs.map(([k, q]) => <label key={k}>{q}<textarea name={`q_${k}`} defaultValue={a.answers[k]} maxLength={8000} /></label>)}<div className="grid"><label>{a.kind === 'audit' ? 'Independent auditor' : 'Assessor'}<input name="assessor" defaultValue={a.assessor} /></label><label>Overall risk<select name="risk" defaultValue={a.risk}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label><label>Next due<input type="date" name="next" defaultValue={a.next_due_on ?? ''} /></label></div><label className="check"><input type="checkbox" name="complete" />Complete. It cannot be changed after this.</label></Form></div></>
}
