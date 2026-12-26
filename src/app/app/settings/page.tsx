import { requireStaff } from '@/lib/auth'
import { Form } from '@/components/form'
import { saveSettings } from '../actions'
export const metadata = { title: 'Settings' }
export default async function P() {
  const o = (await requireStaff('admin')).org
  return <><h1>Settings</h1><div className="card"><Form action={saveSettings} submit="Save settings"><div className="grid"><label>Business name<input name="name" defaultValue={o.name} required /></label><label>Registered legal name<input name="legal_name" defaultValue={o.legal_name} required /></label></div><label>Address<input name="address" defaultValue={o.address} required maxLength={500} /></label>
    <h2>Person who answers privacy questions</h2><div className="grid"><label>Name<input name="contact_name" defaultValue={o.contact_name} required /></label><label>Email<input name="contact_email" type="email" defaultValue={o.contact_email} required /></label><label>Phone<input name="contact_phone" defaultValue={o.contact_phone} /></label></div><label className="check"><input type="checkbox" name="contact_is_dpo" defaultChecked={o.contact_is_dpo} />This person is our Data Protection Officer</label>
    <label>Where people can complain to the Data Protection Board<small>Copy the current address from the Board’s official website</small><input name="board_complaint_url" type="url" defaultValue={o.board_complaint_url} required placeholder="https://" /></label>
    <label>Answer requests within (days)<small>The Rules allow at most 90</small><input name="request_sla_days" type="number" min={1} max={90} defaultValue={o.request_sla_days} required /></label>
    <label className="check"><input type="checkbox" name="allow_children" defaultChecked={o.allow_children} />We collect data about children under 18, and will check each guardian</label><label className="check"><input type="checkbox" name="auto_erase" defaultChecked={o.auto_erase} />Erase people automatically when the retention period ends and the 48-hour warning was sent. If off, your team approves each one.</label><label className="check"><input type="checkbox" name="is_significant" defaultChecked={o.is_significant} />The government has notified us as a Significant Data Fiduciary</label></Form></div></>
}
