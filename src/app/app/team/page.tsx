import { requireStaff } from '@/lib/auth'
import { control } from '@/lib/db'
import { Form } from '@/components/form'
import { invite, setRole } from '../actions'
export const metadata = { title: 'Team' }
const ROLES = [['auditor', 'Auditor: sees records without opening people'], ['agent', 'Agent: handles people and requests'], ['dpo', 'DPO: manages all privacy work'], ['admin', 'Admin: also team, settings and API'], ['owner', 'Owner: also billing and agreements']]
export default async function P() {
  const s = await requireStaff('admin'), us = await control.rows('SELECT u.id, u.name, u.email, u.totp_enabled, m.role FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 ORDER BY u.name', [s.orgId])
  return <><h1>Team</h1>{us.map(u => <div className="card" key={u.id}><div className="row between"><span><b>{u.name}</b><br /><small>{u.email}</small></span><span className="row"><span className="tag">{u.role}</span><span className={`tag ${u.totp_enabled ? 'good' : 'bad'}`}>{u.totp_enabled ? 'Two-step on' : 'Two-step off'}</span></span></div>{u.id !== s.userId && <details><summary>Change</summary><Form action={setRole} submit="Save" tone="plain" hidden={{ user: u.id }}><label>Role<select name="role" defaultValue={u.role}>{ROLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}<option value="remove">Remove from team</option></select></label></Form></details>}</div>)}
    <div className="card"><h2>Invite someone</h2><Form action={invite} submit="Send invitation" clear><label>Email<input name="email" type="email" required /></label><label>Role<select name="role" defaultValue="agent">{ROLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></Form></div></>
}
