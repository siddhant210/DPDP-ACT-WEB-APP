import { notFound } from 'next/navigation'
import Link from 'next/link'
import { z } from 'zod'
import { requireStaff } from '@/lib/auth'
import { audit, withOrg } from '@/lib/db'
import { open } from '@/lib/crypto'
import { reveal } from '@/lib/domain/principals'
import { accessSummary, KINDS, type Kind } from '@/lib/domain/requests'
import { Form } from '@/components/form'
import { Due, when } from '@/components/ui'
import { answerRequest, takeRequest } from '../../actions'
const HINT: Record<Kind, string> = { access: 'The person can already download the summary below from your consent page. Add anything held in your other systems.', correction: 'Correct the data in all your systems. You can fix the name here too.', erasure: 'If you mark this resolved, the person is erased here at once and vendors get erase tasks. Reject only if a law or the purpose needs the data, and say which.', nomination: 'The nominee is already saved. Confirm it to the person.', grievance: 'Look into it, then explain what you found and did.' }
export default async function P({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff('handle'), { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const d = await withOrg(s.orgId, async tx => {
    const r = await tx.one('SELECT * FROM requests WHERE org_id = $1 AND id = $2', [s.orgId, id])
    if (!r) return null
    await audit(tx, s.orgId, { type: 'staff', id: s.userId }, 'request.viewed', `request:${id}`)
    const p = (await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2', [s.orgId, r.principal_id]))!
    return { r, p: reveal(s.orgId, p), places: r.kind === 'erasure' || r.kind === 'access' ? await tx.rows('SELECT name, data_items, erase_steps FROM data_assets WHERE org_id = $1 ORDER BY created_at', [s.orgId]) : [], summary: r.kind === 'access' && !p.erased_at ? await accessSummary(tx, s.orgId, p.id) : null }
  })
  if (!d) notFound()
  const { r, p } = d, kind = r.kind as Kind
  return <><h1>{r.ref}</h1><div className="card"><h2>{KINDS[kind]}</h2><p>From <Link href={`/app/people/${p.id}`}>{p.name ?? 'Erased person'}</Link>, {when(r.created_at)} <Due at={r.due_at} done={!!r.closed_at} /></p><pre>{r.details_enc ? JSON.parse(open(r.details_enc, s.orgId)!).text || 'No details written.' : 'Erased.'}</pre>
    {!r.closed_at && !r.assigned_to && <Form action={takeRequest} submit="Assign to me" tone="plain" hidden={{ id }} />}</div>
    {d.summary && <div className="card"><h2>Data summary (section 11)</h2><pre>{JSON.stringify(d.summary, null, 2)}</pre></div>}
    {!r.closed_at && d.places.length > 0 && <div className="card"><h2>Places to check</h2><p>From your data map.</p><ul>{d.places.map(x => <li key={x.name}><b>{x.name}</b>: {x.data_items.join(', ')}{kind === 'erasure' && x.erase_steps && <><br />{x.erase_steps}</>}</li>)}</ul></div>}
    {r.closed_at ? <div className="card"><h2>Answer sent {when(r.closed_at)}</h2><pre>{r.response_enc ? open(r.response_enc, s.orgId) : 'Erased.'}</pre></div>
      : <div className="card"><h2>Answer</h2><p>{HINT[kind]}</p><Form action={answerRequest} submit="Send answer and close" hidden={{ id }} confirm="Send this answer and close the request?"><label>Outcome<select name="outcome"><option value="resolved">Resolved</option><option value="rejected">Rejected, with reasons</option></select></label>{kind === 'correction' && <label>Correct name<small>Leave empty if the name is right</small><input name="name" maxLength={120} /></label>}<label>Message to the person<textarea name="response" required minLength={10} maxLength={5000} /></label></Form></div>}</>
}
