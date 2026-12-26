import { notFound } from 'next/navigation'
import { z } from 'zod'
import { can, requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { boardDeadline, boardReport, personNotice } from '@/lib/domain/breach'
import { Form } from '@/components/form'
import { Due, when } from '@/components/ui'
import { breachNotify, breachStep } from '../../actions'
import { BreachForm } from '../fields'
export default async function P({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff(), { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const [b, ps] = await withOrg(s.orgId, async tx => [await tx.one('SELECT * FROM breaches WHERE org_id = $1 AND id = $2', [s.orgId, id]), await tx.rows('SELECT code, name FROM purposes WHERE org_id = $1 ORDER BY name', [s.orgId])] as const)
  if (!b) notFound()
  const act = can(s.role, 'manage') && !b.closed_at
  return <><h1>{b.ref}: {b.title}</h1><p>Became aware {when(b.aware_at)} <Due at={boardDeadline(b)} done={!!b.board_detailed_at} /></p>
    <p className="msg warn">This app prepares the reports. You must submit them to the Board yourself, then record it here.</p>
    <div className="card"><h2>1. Tell the Board now {b.board_initial_at && <span className="tag good">Recorded {when(b.board_initial_at)}</span>}</h2><details><summary>Text to submit</summary><pre>{boardReport(b, s.org, false)}</pre></details>{act && !b.board_initial_at && <Form action={breachStep} submit="I submitted this to the Board" confirm="Have you really submitted it?" hidden={{ id, step: 'board_initial' }} />}</div>
    <div className="card"><h2>2. Tell the people affected {b.principals_notified_at && <span className="tag good">{b.principals_notified_count} people, {when(b.principals_notified_at)}</span>}</h2><details><summary>Message they will get</summary><pre>{personNotice(b, s.org)}</pre></details>{act && !b.principals_notified_at && <Form action={breachNotify} submit="Send to affected people" confirm="Send this message now? It cannot be recalled." hidden={{ id }}><label>Who is affected<select name="purpose"><option value="">Everyone we can reach</option>{ps.map(p => <option key={p.code} value={p.code}>People who ever agreed to: {p.name}</option>)}</select></label></Form>}</div>
    <div className="card"><h2>3. Detailed report within 72 hours {b.board_detailed_at && <span className="tag good">Recorded {when(b.board_detailed_at)}</span>}</h2><details><summary>Text to submit</summary><pre>{boardReport(b, s.org, true)}</pre></details>{act && !b.board_detailed_at && <Form action={breachStep} submit="I submitted the detailed report" confirm="Have you really submitted it?" hidden={{ id, step: 'board_detailed' }} />}</div>
    {act && <><div className="card"><h2>Facts</h2><BreachForm b={b} /></div><Form action={breachStep} submit="Close this breach" tone="plain" hidden={{ id, step: 'close' }} /></>}{b.closed_at && <p>Closed {when(b.closed_at)}</p>}</>
}
