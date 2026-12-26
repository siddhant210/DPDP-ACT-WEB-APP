import QR from 'qrcode'
import Link from 'next/link'
import { Form } from '@/components/form'
import { requireUser } from '@/lib/auth'
import { control } from '@/lib/db'
import { decrypt } from '@/lib/crypto'
import { APP_NAME, PLATFORM_ADMINS } from '@/lib/config'
import { addOrganisation, changePassword, confirmMfa, deleteAccount, logout, startMfa, switchOrg } from '../actions'
import { OrgFields } from '../org-fields'
export const metadata = { title: 'Your account' }
export default async function P() {
  const s = await requireUser()
  const u = (await control.one('SELECT totp_secret_enc FROM users WHERE id = $1', [s.userId]))!
  const orgs = await control.rows('SELECT o.id, o.name, m.role FROM memberships m JOIN organisations o ON o.id = m.org_id WHERE m.user_id = $1 AND o.suspended_at IS NULL ORDER BY o.name', [s.userId])
  const secret = !s.mfa && u.totp_secret_enc ? decrypt(u.totp_secret_enc, s.userId) : null
  const qr = secret && await QR.toDataURL(`otpauth://totp/${encodeURIComponent(`${APP_NAME}:${s.email}`)}?secret=${secret}&issuer=${encodeURIComponent(APP_NAME)}`)
  return <main className="wrap" style={{ maxWidth: 640 }}>
    <div className="row between"><h1>{s.name}</h1><Form action={logout} submit="Log out" tone="plain" /></div><p className="muted">{s.email} {PLATFORM_ADMINS.includes(s.email) && s.mfa && <Link href="/platform">Platform admin</Link>}</p>
    <div className="card"><h2>Two-step login</h2>
      {s.mfa ? <p><span className="tag good">On</span> Your account asks for a code at login. {s.orgId && <Link href="/app">Go to your workspace</Link>}</p>
        : secret ? <><p>Scan this with Google Authenticator, Microsoft Authenticator or a similar app. Then type the code it shows.</p><img src={qr!} alt="QR code for your authenticator app" width={200} height={200} /><p><small>Cannot scan? Type this key: <code>{secret}</code></small></p><Form action={confirmMfa} submit="Turn on"><label>6-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label></Form></>
          : <><p>You need this before you can open personal data. Your phone will show a code each time you log in.</p><Form action={startMfa} submit="Set up two-step login" /></>}
    </div>
    <div className="card"><h2>Organisations</h2>{orgs.map(o => <div className="row between" key={o.id} style={{ marginBottom: 8 }}><span>{o.name} <span className="tag">{o.role}</span></span>{o.id === s.orgId ? <span className="tag good">Open now</span> : <Form action={switchOrg} submit="Open" tone="plain" hidden={{ org: o.id }} />}</div>)}
      <details><summary>Add another organisation</summary><Form action={addOrganisation} submit="Add organisation"><OrgFields /></Form></details></div>
    <div className="card"><h2>Change password</h2><Form action={changePassword} submit="Change password" clear><label>Current password<input name="current" type="password" autoComplete="current-password" required /></label><label>New password<input name="password" type="password" minLength={12} autoComplete="new-password" required /></label></Form></div>
    <div className="card" id="delete"><h2>Delete account</h2><p>Your login is deleted at once. Records of work you did stay in each organisation’s audit log under a random id, without your name.</p><Form action={deleteAccount} submit="Delete my account" tone="danger" confirm="Delete your account for good?"><label>Current password<input name="current" type="password" autoComplete="current-password" required /></label></Form></div>
  </main>
}
