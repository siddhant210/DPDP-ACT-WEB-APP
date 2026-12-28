import { notFound } from 'next/navigation'
import Link from 'next/link'
import { z } from 'zod'
import { can, requireStaff } from '@/lib/auth'
import { audit, withOrg } from '@/lib/db'
import { open } from '@/lib/crypto'
import { GUARDIAN_METHODS, reveal } from '@/lib/domain/principals'
import { Form } from '@/components/form'
import { Table, when } from '@/components/ui'
import { erase, setHold, verifyGuardian } from '../../actions'
export default async function P({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff('handle'), { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const d = await withOrg(s.orgId, async tx => {
    const row = await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2', [s.orgId, id])
    if (!row) return null
    await audit(tx, s.orgId, { type: 'staff', id: s.userId }, 'principal.viewed', `principal:${id}`)
    return { p: reveal(s.orgId, row), events: await tx.rows('SELECT e.*, n.version FROM consent_events e JOIN notice_versions n ON n.id = e.notice_version_id WHERE e.org_id = $1 AND e.principal_id = $2 ORDER BY e.seq DESC LIMIT 200', [s.orgId, id]), reqs: await tx.rows('SELECT * FROM requests WHERE org_id = $1 AND principal_id = $2 ORDER BY created_at DESC', [s.orgId, id]) }
  })
  if (!d) notFound()
  const { p } = d
  return <><h1>{p.name ?? 'Erased person'}</h1>
    <div className="card"><table><tbody><tr><th>Contact</th><td>{p.contact ?? '–'} {p.contact && <span className={`tag ${p.contact_verified_at ? 'good' : 'warn'}`}>{p.contact_verified_at ? 'Verified' : 'Not verified'}</span>}</td></tr><tr><th>Type</th><td>{p.category}{p.adult_notice_at && <span className="tag warn">Now 18: get their own consent</span>}</td></tr>{p.birth_enc && <tr><th>Date of birth</th><td>{open(p.birth_enc, s.orgId)}</td></tr>}
      {p.guardian && <tr><th>Guardian</th><td>{p.guardian.name} ({p.guardian.relationship}), {p.guardian.contact} <span className={`tag ${p.guardian_status === 'verified' ? 'good' : 'warn'}`}>{p.guardian_status}</span>{p.guardian_method && <small> {p.guardian_method.replaceAll('_', ' ')} {open(p.guardian_reference, s.orgId)}</small>}</td></tr>}
      {p.nominee && <tr><th>Nominee</th><td>{p.nominee.name}, {p.nominee.contact} {p.nominee.relationship}</td></tr>}<tr><th>Your reference</th><td>{p.external_ref ?? '–'}</td></tr><tr><th>Last contact</th><td>{when(p.last_activity_at)}</td></tr>{p.erasure_due_at && <tr><th>Erasure due</th><td>{when(p.erasure_due_at)}</td></tr>}{p.erased_at && <tr><th>Erased</th><td>{when(p.erased_at)}</td></tr>}</tbody></table></div>
    {p.category !== 'adult' && !p.erased_at && p.guardian_status !== 'verified' && <div className="card"><h2>Check the guardian</h2><p>Section 9 needs verifiable consent. Confirm that this person is an adult and the parent or lawful guardian. Do not store a copy of an identity document here.</p><Form action={verifyGuardian} submit="Save result" hidden={{ id }}><div className="grid"><label>How you checked<select name="method">{Object.entries(GUARDIAN_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label><label>Result<select name="result"><option value="verified">Verified</option><option value="rejected">Not verified</option></select></label></div><label>Reference<small>For example a token number. Not an Aadhaar number.</small><input name="reference" maxLength={200} /></label></Form></div>}
    <div className="card"><h2>Consent history</h2><Table empty="No consent recorded." head={['When', 'Purpose', 'Choice', 'By', 'Notice', '']} rows={d.events.map(e => [when(e.created_at), e.purpose_code, <span key="a" className={`tag ${e.action === 'granted' ? 'good' : ''}`}>{e.action}</span>, `${e.actor}, ${e.identity_method.replaceAll('_', ' ')}`, e.version, <Link key="r" href={`/app/receipt/${e.receipt_id}`}>Receipt</Link>])} /></div>
    <div className="card"><h2>Requests</h2><Table empty="No requests." head={['Reference', 'Kind', 'Status']} rows={d.reqs.map(r => [<Link key="r" href={`/app/requests/${r.id}`}>{r.ref}</Link>, r.kind, r.status])} /></div>
    {can(s.role, 'manage') && !p.erased_at && <><div className="card"><h2>Legal hold</h2><p>Use this only when a law or court needs you to keep the data. It stops erasure.</p><Form action={setHold} submit="Save" tone="plain" hidden={{ id }}><label>Reason<small>Leave empty to remove the hold</small><input name="reason" defaultValue={p.legal_hold_reason ?? ''} maxLength={500} /></label></Form></div>
      <div className="card"><h2>Erase this person</h2><p>This removes the name, contacts and request text for good, and creates erase tasks for your vendors. The consent history stays without a name.</p><Form action={erase} submit="Erase" tone="danger" hidden={{ id }}><label>Type ERASE<input name="confirm" required autoComplete="off" /></label></Form></div></>}</>
}
