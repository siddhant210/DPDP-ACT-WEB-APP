import { can, requireStaff } from '@/lib/auth'
import { withOrg, type Row } from '@/lib/db'
import { LEGITIMATE_USES } from '@/lib/templates'
import { Form } from '@/components/form'
import { savePurpose } from '../actions'
export const metadata = { title: 'Purposes' }
function Editor({ p, vendors }: { p?: Row; vendors: Row[] }) {
  return <Form action={savePurpose} submit={p ? 'Save' : 'Add purpose'} clear={!p} hidden={p ? { id: p.id, code: p.code } : undefined}>
    <div className="grid"><label>Name people see<input name="name" defaultValue={p?.name} required maxLength={120} /></label>{!p && <label>Code for your systems<input name="code" required pattern="[a-z0-9_]{2,60}" placeholder="home_delivery" /></label>}</div>
    <label>What you do with the data, in plain words<textarea name="description" defaultValue={p?.description} required maxLength={1000} /></label>
    <label>Data you use<small>Separate with commas. List only what is needed.</small><input name="data_items" defaultValue={p?.data_items.join(', ')} required /></label>
    <div className="grid"><label>Legal basis<select name="legal_basis" defaultValue={p?.legal_basis ?? 'consent'}><option value="consent">Consent</option><option value="legitimate_use">Legitimate use (section 7)</option></select></label>
      <label>Section 7 use<small>Only for legitimate use</small><select name="clause" defaultValue={p?.legitimate_use_clause ?? ''}><option value="">Not used</option>{Object.entries(LEGITIMATE_USES).map(([k, v]) => <option key={k} value={k}>{k} {v}</option>)}</select></label>
      <label>Keep for (days)<small>After last contact</small><input name="retention_days" type="number" min={1} max={36500} defaultValue={p?.retention_days ?? 1095} required /></label></div>
    <label className="check"><input type="checkbox" name="tracking" defaultChecked={p?.tracking_or_ads} />This tracks behaviour or targets advertising. It will be blocked for children.</label>
    {vendors.length > 0 && <fieldset style={{ border: 0, padding: 0 }}><legend><b>Shared with</b></legend>{vendors.map(v => <label className="check" key={v.id}><input type="checkbox" name="vendors" value={v.id} defaultChecked={p?.processor_ids.includes(v.id)} />{v.name}</label>)}</fieldset>}
    {p && <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} />In use</label>}
  </Form>
}
export default async function P() {
  const s = await requireStaff(), edit = can(s.role, 'manage')
  const [ps, vendors] = await withOrg(s.orgId, async tx => [await tx.rows('SELECT * FROM purposes WHERE org_id = $1 ORDER BY active DESC, created_at, code', [s.orgId]), await tx.rows('SELECT id, name FROM processors WHERE org_id = $1 AND active ORDER BY name', [s.orgId])])
  return <><h1>Purposes</h1><p className="muted">These came from a template for your type of business. Change them to match what you really do.</p>
    {ps.map(p => <div className="card" key={p.id}><div className="row between"><h2 style={{ margin: 0 }}>{p.name}</h2><span className="row"><code>{p.code}</code><span className={`tag ${p.legal_basis === 'consent' ? 'good' : ''}`}>{p.legal_basis === 'consent' ? 'Consent' : `Section ${p.legitimate_use_clause}`}</span>{!p.active && <span className="tag bad">Not in use</span>}</span></div><p>{p.description}</p><small>{p.data_items.join(', ')} · {p.retention_days} days</small>{edit && <details><summary>Edit</summary><Editor p={p} vendors={vendors} /></details>}</div>)}
    {edit && <div className="card"><h2>Add a purpose</h2><Editor vendors={vendors} /></div>}</>
}
