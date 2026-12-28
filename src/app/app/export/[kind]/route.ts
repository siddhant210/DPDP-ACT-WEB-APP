import { can, currentSession } from '@/lib/auth'
import { REQUIRE_MFA } from '@/lib/config'
import { audit, withOrg, type Row } from '@/lib/db'
import { reveal } from '@/lib/domain/principals'

/** Values that a spreadsheet would run as a formula are made plain text. */
const cell = (v: unknown) => { let s = v == null ? '' : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"` }
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const s = await currentSession(), { kind } = await params
  if (!s?.orgId || !s.role || !s.verified || (REQUIRE_MFA && !s.mfa) || !can(s.role, 'manage')) return new Response('Not allowed', { status: 403 })
  if (kind !== 'audit' && kind !== 'consents' && kind !== 'datamap') return new Response('Not found', { status: 404 })
  const org = s.orgId, limit = 50_000, after = Math.max(0, Number(new URL(req.url).searchParams.get('after')) || 0)
  const rows: Row[] = await withOrg(org, async tx => {
    await audit(tx, org, { type: 'staff', id: s.userId }, `export.${kind}`, 'export', { after })
    if (kind === 'audit') return tx.rows('SELECT seq, at, actor_type, actor_id, action, subject, details, prev_hash, hash FROM audit_log WHERE org_id = $1 AND seq > $2 ORDER BY seq LIMIT $3', [org, after, limit])
    if (kind === 'datamap') return (await tx.rows('SELECT a.*, v.name AS vendor FROM data_assets a LEFT JOIN processors v ON v.org_id = a.org_id AND v.id = a.processor_id WHERE a.org_id = $1 ORDER BY a.created_at', [org])).map(a => ({ place: a.name, type: a.kind, kept_with: a.vendor ?? 'us', country: a.country, data: a.data_items.join('; '), purposes: a.purpose_codes.join('; '), source: a.source, in_charge: a.owner, how_to_erase: a.erase_steps }))
    const names = new Map<string, ReturnType<typeof reveal>>()
    const ev = await tx.rows(`SELECT e.*, n.version, n.content_sha256, p.name_enc, p.contact_enc, p.guardian_enc, p.nominee_enc, p.external_ref FROM consent_events e JOIN notice_versions n ON n.id = e.notice_version_id JOIN principals p ON p.id = e.principal_id WHERE e.org_id = $1 AND e.seq > $2 ORDER BY e.seq LIMIT $3`, [org, after, limit])
    return ev.map(e => { if (!names.has(e.principal_id)) names.set(e.principal_id, reveal(org, { ...e, id: e.principal_id })); const p = names.get(e.principal_id)!
      return { seq: e.seq, time: e.created_at, person_id: e.principal_id, name: p.name ?? 'erased', contact: p.contact ?? p.guardian?.contact, your_reference: e.external_ref, purpose: e.purpose_code, choice: e.action, by: e.actor, identity_check: e.identity_method, language: e.language, notice_version: e.version, notice_sha256: e.content_sha256, receipt: e.receipt_id, event_sha256: e.event_hash } })
  })
  const head = Object.keys(rows[0] ?? { empty: '' })
  const headers: Record<string, string> = { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${kind}-${new Date().toISOString().slice(0, 10)}.csv"` }
  if (rows.length === limit) headers['x-next-after'] = String(rows.at(-1)!.seq)
  return new Response('\ufeff' + [head.map(cell).join(','), ...rows.map(r => head.map(h => cell(r[h])).join(','))].join('\r\n'), { headers })
}
