import type { Tx } from '@/lib/db'
import { reveal } from '@/lib/domain/principals'
import type { NoticeContent } from '@/lib/domain/notice'
import { LANGUAGES } from '@/lib/i18n'
import { PrintButton } from './form'

export async function receiptData(tx: Tx, orgId: string, receipt: string) {
  const events = await tx.rows('SELECT * FROM consent_events WHERE org_id = $1 AND receipt_id = $2 ORDER BY seq', [orgId, receipt])
  if (!events.length) return null
  const person = reveal(orgId, (await tx.one('SELECT * FROM principals WHERE org_id = $1 AND id = $2', [orgId, events[0].principal_id]))!)
  const notices = new Map((await tx.rows('SELECT * FROM notice_versions WHERE org_id = $1 AND id = ANY($2)', [orgId, [...new Set(events.map(e => e.notice_version_id))]])).map(n => [n.id, n]))
  return { receipt, events, person, notices }
}
export function Receipt({ d }: { d: NonNullable<Awaited<ReturnType<typeof receiptData>>> }) {
  const e = d.events[0], b = (d.notices.get(e.notice_version_id)!.content as NoticeContent).business
  return <div className="card"><h1>Consent receipt</h1><p>{b.legal_name}, {b.address}</p>
    <table><tbody>
      <tr><th>Receipt</th><td><code>{d.receipt}</code></td></tr><tr><th>Person</th><td>{d.person.name ?? 'Erased'}{d.person.guardian && ` (guardian: ${d.person.guardian.name})`}</td></tr>
      <tr><th>Time</th><td>{new Date(e.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long', timeStyle: 'medium' })} IST</td></tr>
      <tr><th>Given by</th><td>{e.actor}, checked by {e.identity_method.replaceAll('_', ' ')}</td></tr><tr><th>Notice language</th><td>{LANGUAGES[e.language]}</td></tr></tbody></table>
    <div className="scroll"><table><thead><tr><th>Purpose</th><th>Choice</th><th>Notice</th><th>Fingerprint</th></tr></thead><tbody>{d.events.map(x => { const n = d.notices.get(x.notice_version_id)!; return <tr key={x.id}><td>{(n.content as NoticeContent).purposes.find(p => p.code === x.purpose_code)?.name ?? x.purpose_code}</td><td><b>{x.action}</b></td><td>{n.version}</td><td><code>{x.event_hash}</code></td></tr> })}</tbody></table></div>
    <p><small>Keep this receipt. The fingerprints let anyone check that the stored record was not changed. Questions: {b.contact_name}, {b.contact_email}</small></p><PrintButton label="Print or save as PDF" /></div>
}
