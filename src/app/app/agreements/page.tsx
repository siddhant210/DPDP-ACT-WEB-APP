import { requireStaff } from '@/lib/auth'
import { control } from '@/lib/db'
import { DOCS, type Doc } from '@/lib/legal'
import { Markdown } from '@/components/markdown'
import { when } from '@/components/ui'
export const metadata = { title: 'Agreements' }
export default async function P() {
  const s = await requireStaff(), rows = await control.rows('SELECT * FROM agreement_acceptances WHERE org_id = $1 ORDER BY accepted_at DESC', [s.orgId])
  return <><h1>Agreements</h1><p>The exact text your business accepted.</p>{rows.map(a => <div className="card" key={a.id}><h2>{DOCS[a.document as Doc]} {a.version}</h2><p>Accepted by {a.signatory_name}, {a.signatory_title}, {when(a.accepted_at)}<br /><small>Fingerprint <code>{a.content_sha256}</code></small></p><details><summary>Read it</summary><Markdown text={a.content} /></details></div>)}</>
}
