import QR from 'qrcode'
import Link from 'next/link'
import { requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { APP_URL } from '@/lib/config'
import { buildNotice, latestNotice, noticeProblems } from '@/lib/domain/notice'
import { SAFEGUARDS } from '@/lib/templates'
export const metadata = { title: 'Overview' }
export default async function P() {
  const s = await requireStaff()
  const { c, notice, problems } = await withOrg(s.orgId, async tx => ({ notice: await latestNotice(tx, s.orgId), problems: noticeProblems(await buildNotice(tx, s.orgId)), c: (await tx.one(`SELECT
    (SELECT count(*) FROM principals WHERE org_id=$1 AND erased_at IS NULL) people,
    (SELECT count(*) FROM requests WHERE org_id=$1 AND closed_at IS NULL) open, (SELECT count(*) FROM requests WHERE org_id=$1 AND closed_at IS NULL AND due_at < now()) late,
    (SELECT count(*) FROM breaches WHERE org_id=$1 AND closed_at IS NULL) breaches, (SELECT count(*) FROM principals WHERE org_id=$1 AND guardian_status='pending' AND erased_at IS NULL) guardians,
    (SELECT count(*) FROM processor_tasks WHERE org_id=$1 AND confirmed_at IS NULL) tasks, (SELECT count(*) FROM processors WHERE org_id=$1 AND active AND recipient_type='processor' AND (contract_signed_on IS NULL OR contract_expires_on < current_date)) contracts,
    (SELECT count(*) FROM principals WHERE org_id=$1 AND erasure_due_at < now() AND erased_at IS NULL) erasure, (SELECT count(*) FROM safeguards WHERE org_id=$1 AND status='yes') safe,
    (SELECT count(*) FROM messages WHERE org_id=$1 AND sent_at IS NULL AND attempts >= 6) failed`, [s.orgId]))! }))
  const url = `${APP_URL}/p/${s.org.slug}`, qr = await QR.toDataURL(url, { width: 320, margin: 1 })
  const tiles: [string, number, string, boolean][] = [['People', c.people, '/app/people', false], ['Open requests', c.open, '/app/requests', false], ['Late requests', c.late, '/app/requests', true], ['Open breaches', c.breaches, '/app/breaches', true], ['Guardian checks waiting', c.guardians, '/app/people?show=guardians', true], ['Vendor confirmations waiting', c.tasks, '/app/vendors', true], ['Vendors without a valid contract', c.contracts, '/app/vendors', true], ['Ready to erase', c.erasure, '/app/people?show=erasure', true]]
  return <><h1>Overview</h1>
    {problems.length > 0 && <div className="msg warn"><b>Finish setup before you collect consent</b><ul style={{ margin: 0 }}>{problems.map(p => <li key={p}>{p}</li>)}</ul></div>}
    {!problems.length && !notice && <p className="msg warn">Your notice is ready. <Link href="/app/notice">Check it and publish it</Link>.</p>}
    {c.failed > 0 && <p className="msg bad">{c.failed} message(s) could not be delivered after 6 tries. Contact these people another way.</p>}
    <div className="grid tiles">{tiles.map(([n, v, h, bad]) => <Link className="tile" key={n} href={h}><b className={bad && v ? 'bad' : ''} style={{ background: 'none' }}>{v}</b>{n}</Link>)}</div>
    <div className="card"><h2>Your consent page</h2>{notice ? <div className="row"><img src={qr} width={150} height={150} alt="QR code that opens your consent page" /><div><p><a href={url}>{url}</a></p><p>Put this link in your app, emails and bills. Print the QR code for your counter.</p><a className="btn plain" href={qr} download="consent-qr.png">Download QR code</a></div></div> : <p>It opens after you publish your notice.</p>}</div>
    <div className="card"><h2>Security checklist</h2><p>{c.safe} of {SAFEGUARDS.length} safeguards in place. <Link href="/app/assessments">Review them</Link></p></div></>
}
