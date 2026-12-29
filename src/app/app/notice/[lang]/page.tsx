import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { isRtl, LANGUAGES, STRINGS, type StringKey } from '@/lib/i18n'
import { DRAFTS } from '@/lib/drafts'
import { Form } from '@/components/form'
import { saveTexts } from '../../actions'
export default async function P({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params, s = await requireStaff('manage')
  if (!Object.hasOwn(LANGUAGES, lang) || lang === 'en') notFound()
  const [texts, ps] = await withOrg(s.orgId, async tx => [(await tx.one('SELECT texts FROM notice_drafts WHERE org_id = $1', [s.orgId]))?.texts ?? {}, await tx.rows('SELECT * FROM purposes WHERE org_id = $1 AND active ORDER BY created_at, code', [s.orgId])] as const)
  const d = { dir: isRtl(lang) ? 'rtl' : 'ltr', lang } as const
  return <><h1>{LANGUAGES[lang]}</h1><p>Translate every box. The language appears on your page after everything is filled in and you publish again.</p><div className="card"><Form action={saveTexts} submit="Save draft" hidden={{ lang }}>
    <label>Introduction<small>{texts.en?.intro}</small><textarea name="intro" {...d} defaultValue={texts[lang]?.intro} required /></label>
    {ps.map(p => <div className="purpose" key={p.id}><h3>{p.name}</h3><label>Name<input name={`name_${p.id}`} {...d} defaultValue={p.translations[lang]?.name} /></label><label>Description<small>{p.description}</small><textarea name={`desc_${p.id}`} {...d} defaultValue={p.translations[lang]?.description} /></label><label>Data, separated by commas<small>{p.data_items.join(', ')}</small><input name={`items_${p.id}`} {...d} defaultValue={p.translations[lang]?.data_items?.join(', ')} /></label></div>)}
    {!STRINGS[lang] && <><h2>Standard wording</h2>{DRAFTS[lang] && <p className="msg warn">These are machine-made drafts. A fluent speaker must read and correct every line.</p>}{(Object.entries(STRINGS.en) as [StringKey, string][]).map(([k, v]) => <label key={k}>{v}<input name={`s_${k}`} {...d} defaultValue={texts[lang]?.strings?.[k] || DRAFTS[lang]?.[k]} /></label>)}<label className="check"><input type="checkbox" name="reviewed" defaultChecked={texts[lang]?.reviewed} />A fluent speaker has checked every line on this page</label></>}
  </Form></div></>
}
