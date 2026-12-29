import 'server-only'
import { audit, type Actor, type Tx } from '../db'
import { sha256 } from '../crypto'
import { UserError } from '../errors'
import { STRINGS, type StringKey } from '../i18n'

export interface NoticePurpose { code: string; name: string; description: string; data_items: string[]; legal_basis: 'consent' | 'legitimate_use'; legitimate_use_clause: string | null; tracking_or_ads: boolean; retention_days: number
  recipients: { name: string; service: string; country: string }[]; translations: Record<string, { name: string; description: string; data_items: string[] }> }
export interface NoticeContent {
  business: { name: string; legal_name: string; address: string; contact_name: string; contact_email: string; contact_phone: string; contact_is_dpo: boolean; board_complaint_url: string }
  languages: string[]
  intro: Record<string, string>
  strings: Record<string, Partial<Record<StringKey, string>>>
  purposes: NoticePurpose[]
}
export type DraftTexts = Record<string, { intro?: string; strings?: Partial<Record<StringKey, string>>; reviewed?: boolean }>

/** Lists what is still missing before a language can be offered. */
export function missingFor(lang: string, texts: DraftTexts, purposes: Pick<NoticePurpose, 'name' | 'translations'>[]) {
  const out: string[] = []
  if (!texts[lang]?.intro?.trim()) out.push('introduction')
  if (lang === 'en') return out
  for (const p of purposes) { const t = p.translations[lang]; if (!t?.name || !t.description || !t.data_items?.length) out.push(`purpose "${p.name}"`) }
  if (!STRINGS[lang]) for (const k of Object.keys(STRINGS.en) as StringKey[]) if (!texts[lang]?.strings?.[k]?.trim()) { out.push('standard wording'); break }
  if (!STRINGS[lang] && !texts[lang]?.reviewed) out.push('check by a fluent speaker')
  return out
}

export async function buildNotice(tx: Tx, orgId: string): Promise<NoticeContent> {
  const o = (await tx.one('SELECT * FROM organisations WHERE id = $1', [orgId]))!
  const purposes = await tx.rows('SELECT * FROM purposes WHERE org_id = $1 AND active ORDER BY legal_basis, created_at, code', [orgId])
  const vendors = new Map((await tx.rows('SELECT * FROM processors WHERE org_id = $1 AND active', [orgId])).map(v => [v.id, v]))
  const texts: DraftTexts = (await tx.one('SELECT texts FROM notice_drafts WHERE org_id = $1', [orgId]))?.texts ?? {}
  const items = purposes.map(p => ({
    code: p.code, name: p.name, description: p.description, data_items: p.data_items, legal_basis: p.legal_basis, legitimate_use_clause: p.legitimate_use_clause,
    tracking_or_ads: p.tracking_or_ads, retention_days: p.retention_days, translations: p.translations,
    recipients: p.processor_ids.filter((i: string) => vendors.has(i)).map((i: string) => { const v = vendors.get(i)!; return { name: v.name, service: v.service, country: v.country } }),
  })) as NoticePurpose[]
  const languages = ['en', ...Object.keys(texts).filter(l => l !== 'en' && !missingFor(l, texts, items).length).sort()]
  return {
    business: { name: o.name, legal_name: o.legal_name, address: o.address, contact_name: o.contact_name, contact_email: o.contact_email, contact_phone: o.contact_phone, contact_is_dpo: o.contact_is_dpo, board_complaint_url: o.board_complaint_url },
    languages, intro: Object.fromEntries(languages.map(l => [l, texts[l]?.intro ?? ''])),
    strings: Object.fromEntries(languages.map(l => [l, texts[l]?.strings ?? {}])), purposes: items,
  }
}

export function noticeProblems(c: NoticeContent) {
  const b = c.business, out: string[] = []
  if (!c.intro.en) out.push('Write the English introduction.')
  if (!c.purposes.length) out.push('Add at least one purpose.')
  if (!b.legal_name || !b.address) out.push('Add your legal name and address in Settings.')
  if (!b.contact_name || !b.contact_email) out.push('Add the person who answers privacy questions in Settings (section 6(3), 8(9)).')
  if (!/^https:\/\//.test(b.board_complaint_url)) out.push('Add the web address where people can complain to the Data Protection Board in Settings (section 5(1)(iii)).')
  return out
}

/** A published notice can never be edited, so every consent points to the exact words the person saw. */
export async function publishNotice(tx: Tx, orgId: string, actor: Actor) {
  await tx.rows('SELECT pg_advisory_xact_lock(hashtextextended($1, 8))', [orgId])
  const content = await buildNotice(tx, orgId)
  const problems = noticeProblems(content)
  if (problems.length) throw new UserError(problems.join(' '))
  const json = JSON.stringify(content), hash = sha256(json)
  if ((await latestNotice(tx, orgId))?.content_sha256 === hash) throw new UserError('Nothing has changed since the last published version.')
  const n = (await tx.one('SELECT count(*) AS n FROM notice_versions WHERE org_id = $1', [orgId]))!.n + 1
  const version = `${new Date().getUTCFullYear()}.${n}`
  const row = (await tx.one('INSERT INTO notice_versions (org_id, version, content, content_sha256, published_by) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [orgId, version, json, hash, actor.id]))!
  await audit(tx, orgId, actor, 'notice.published', `notice:${row.id}`, { version, sha256: hash })
  return row
}
export const latestNotice = (tx: Tx, orgId: string) =>
  tx.one('SELECT * FROM notice_versions WHERE org_id = $1 ORDER BY published_at DESC LIMIT 1', [orgId])
