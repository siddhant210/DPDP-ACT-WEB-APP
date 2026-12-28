import { can, requireStaff } from '@/lib/auth'
import { withOrg, type Row } from '@/lib/db'
import { ASSET_KINDS, mapGaps, type Asset } from '@/lib/datamap'
import { Form } from '@/components/form'
import { DataItems } from '@/components/data-items'
import { addSuggested, removeAsset, saveAsset } from '../actions'
export const metadata = { title: 'Data map' }
function Editor({ a, purposes, vendors }: { a?: Row; purposes: Row[]; vendors: Row[] }) {
  return <Form action={saveAsset} submit={a ? 'Save' : 'Add place'} clear={!a} hidden={a ? { id: a.id } : undefined}>
    <div className="grid"><label>Place<input name="name" defaultValue={a?.name} required maxLength={120} placeholder="Front desk register" /></label><label>Type<select name="kind" defaultValue={a?.kind ?? 'software'}>{Object.entries(ASSET_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Kept with vendor<select name="processor_id" defaultValue={a?.processor_id ?? ''}><option value="">We keep it ourselves</option>{vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label><label>Country<input name="country" defaultValue={a?.country ?? 'India'} required maxLength={80} /></label>
      <label>Where the data comes from<input name="source" defaultValue={a?.source} maxLength={200} placeholder="The person, on our form" /></label><label>Team member in charge<input name="owner" defaultValue={a?.owner} maxLength={120} /></label></div>
    <DataItems value={a?.data_items} />
    <fieldset style={{ border: 0, padding: 0 }}><legend><b>Used for</b></legend>{purposes.map(p => <label className="check" key={p.code}><input type="checkbox" name="purposes" value={p.code} defaultChecked={a?.purpose_codes.includes(p.code)} />{p.name}</label>)}</fieldset>
    <label>How to erase one person here<small>Your team sees this when someone asks for erasure</small><textarea name="erase_steps" defaultValue={a?.erase_steps} maxLength={2000} /></label></Form>
}
export default async function P() {
  const s = await requireStaff(), edit = can(s.role, 'manage')
  const [assets, purposes, vendors] = await withOrg(s.orgId, async tx => [await tx.rows('SELECT * FROM data_assets WHERE org_id = $1 ORDER BY created_at', [s.orgId]), await tx.rows('SELECT * FROM purposes WHERE org_id = $1 AND active ORDER BY created_at, code', [s.orgId]), await tx.rows('SELECT id, name FROM processors WHERE org_id = $1 AND active ORDER BY name', [s.orgId])])
  const gaps = mapGaps(assets as unknown as Asset[], purposes as never, vendors as never), name = (c: string) => purposes.find(p => p.code === c)?.name
  return <><h1>Data map</h1><p>Every place where you keep personal data, what is there and why. You need this to answer requests, to erase data everywhere, and to act fast in a breach.</p>
    {!assets.length && edit && <div className="card"><h2>Start quickly</h2><p>We can add the usual places for your type of business. Then correct them to match what you really do.</p><Form action={addSuggested} submit="Add the usual places" /></div>}
    {assets.length > 0 && <div className="card"><h2>Check</h2>{gaps.length ? <ul>{gaps.map(g => <li key={g}>{g}</li>)}</ul> : <p className="msg good">Your data map matches your notice.</p>}{edit && <a className="btn plain" href="/app/export/datamap">Download as a spreadsheet</a>}</div>}
    {assets.map(a => { const v = vendors.find(x => x.id === a.processor_id); return <div className="card" key={a.id}><div className="row between"><h2 style={{ margin: 0 }}>{a.name}</h2><span className="row"><span className="tag">{ASSET_KINDS[a.kind as 'paper']}</span>{a.country.trim().toLowerCase() !== 'india' && <span className="tag warn">{a.country}</span>}</span></div>
      <p><b>Data:</b> {a.data_items.join(', ')}<br /><b>For:</b> {a.purpose_codes.map(name).filter(Boolean).join(', ') || 'no purpose'}{v && <><br /><b>Kept with:</b> {v.name}</>}{a.owner && <><br /><b>In charge:</b> {a.owner}</>}</p>
      {edit && <details><summary>Edit</summary><Editor a={a} purposes={purposes} vendors={vendors} /><hr /><Form action={removeAsset} submit="Remove from the map" tone="danger" confirm="Remove this place from the map? This does not delete the data itself." hidden={{ id: a.id }} /></details>}</div> })}
    {edit && <div className="card"><h2>Add a place</h2><Editor purposes={purposes} vendors={vendors} /></div>}</>
}
