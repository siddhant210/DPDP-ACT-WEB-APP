import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { PrintButton } from '@/components/form'
import { Markdown } from '@/components/markdown'
import { when } from '@/components/ui'
import { requirePlatformAdmin } from '@/lib/auth'
import { sha256 } from '@/lib/crypto'
import { control } from '@/lib/db'
import { DOCS, type Doc } from '@/lib/legal'
export const metadata = { title: 'Signed agreement' }
/** The exact text one business accepted, ready to print or save as PDF. */
export default async function P({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin()
  const { id } = await params
  const a = z.uuid().safeParse(id).success ? await control.one('SELECT a.*, o.name, o.legal_name FROM agreement_acceptances a JOIN organisations o ON o.id = a.org_id WHERE a.id = $1', [id]) : null
  if (!a) notFound()
  const same = sha256(a.content) === a.content_sha256
  return <main className="wrap"><p className="noprint"><Link href="/platform">Back to customers</Link></p>
    <div className="card"><h1>{DOCS[a.document as Doc] ?? a.document}</h1>
      <table><tbody><tr><th>Business</th><td>{a.name}<br /><small>{a.legal_name}</small></td></tr><tr><th>Accepted by</th><td>{a.signatory_name}, {a.signatory_title}</td></tr><tr><th>When</th><td>{when(a.accepted_at)} (India time)</td></tr><tr><th>From IP address</th><td>{a.ip}</td></tr><tr><th>Version</th><td>{a.version}</td></tr>
        <tr><th>Fingerprint</th><td><code>{a.content_sha256}</code> <span className={`tag ${same ? 'good' : 'bad'}`}>{same ? 'Text matches' : 'Text does not match'}</span></td></tr></tbody></table>
      <p className="muted">Business names are as they are today. The text below is exactly what was accepted.</p><PrintButton label="Print or save as PDF" /></div>
    <div className="card"><Markdown text={a.content} /></div></main>
}
