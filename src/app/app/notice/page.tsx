import Link from 'next/link'
import { can, requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { LANGUAGES, STRINGS } from '@/lib/i18n'
import { DRAFTS } from '@/lib/drafts'
import { buildNotice, missingFor, noticeProblems } from '@/lib/domain/notice'
import { Form } from '@/components/form'
import { Table, when } from '@/components/ui'
import { publish, saveTexts } from '../actions'
export const metadata = { title: 'Notice' }
export default async function P() {
  const s = await requireStaff(), edit = can(s.role, 'manage')
  const { draft, texts, versions } = await withOrg(s.orgId, async tx => ({ draft: await buildNotice(tx, s.orgId), texts: (await tx.one('SELECT texts FROM notice_drafts WHERE org_id = $1', [s.orgId]))?.texts ?? {}, versions: await tx.rows('SELECT * FROM notice_versions WHERE org_id = $1 ORDER BY published_at DESC', [s.orgId]) }))
  const problems = noticeProblems(draft)
  return <><h1>Notice</h1>
    {edit && <div className="card"><h2>Introduction in English</h2><Form action={saveTexts} submit="Save draft" tone="plain" hidden={{ lang: 'en' }}><label>First words people read<textarea name="intro" defaultValue={texts.en?.intro} required maxLength={4000} /></label></Form></div>}
    <div className="card"><h2>Publish</h2>{problems.length ? <ul>{problems.map(p => <li key={p}>{p}</li>)}</ul> : <p>Languages in the next version: {draft.languages.map(l => LANGUAGES[l]).join(', ')}. A published version can never be edited, so each consent points to the exact words shown.</p>}{edit && !problems.length && <Form action={publish} submit="Publish new version" confirm="Publish this notice to the public?" />}</div>
    <div className="card"><h2>Languages</h2><p>People must be able to read the notice in English or any of the 22 Eighth Schedule languages. Hindi wording is built in. Eight more have draft standard wording. A language opens to the public only after a fluent speaker has checked it.</p>
      <div className="row">{Object.entries(LANGUAGES).filter(([l]) => l !== 'en').map(([l, n]) => { const ready = !missingFor(l, texts, draft.purposes).length; return <Link key={l} href={`/app/notice/${l}`} className={`tag ${ready ? 'good' : STRINGS[l] || DRAFTS[l] || texts[l] ? 'warn' : ''}`}>{n}{ready ? ' ✓' : ''}</Link> })}</div></div>
    <div className="card"><h2>Published versions</h2><Table empty="Nothing published yet." head={['Version', 'Published', 'Languages', 'Fingerprint']} rows={versions.map(v => [v.version, when(v.published_at), v.content.languages.map((l: string) => LANGUAGES[l]).join(', '), <code key="h">{v.content_sha256.slice(0, 20)}…</code>])} /></div></>
}
