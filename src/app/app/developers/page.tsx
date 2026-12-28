import { requireStaff } from '@/lib/auth'
import { control, withOrg } from '@/lib/db'
import { APP_URL } from '@/lib/config'
import { Form } from '@/components/form'
import { Table, when } from '@/components/ui'
import { addWebhook, createKey, removeWebhook, revokeKey, saveOrigins } from '../actions'
export const metadata = { title: 'Developers' }
export default async function P() {
  const s = await requireStaff('admin'), keys = await control.rows('SELECT * FROM api_keys WHERE org_id = $1 ORDER BY created_at DESC', [s.orgId])
  const [hooks, failed] = await withOrg(s.orgId, async tx => [await tx.rows('SELECT * FROM webhooks WHERE org_id = $1 ORDER BY created_at', [s.orgId]), await tx.rows('SELECT event, attempts, last_error, created_at FROM webhook_deliveries WHERE org_id = $1 AND delivered_at IS NULL AND attempts > 0 ORDER BY created_at DESC LIMIT 20', [s.orgId])])
  return <><h1>Developers</h1>
    <div className="card"><h2>Button for your website</h2><pre>{`<script src="${APP_URL}/widget.js" data-org="${s.org.slug}" data-label="Privacy choices"></script>`}</pre><h3>Or show the whole form inside your page</h3><pre>{`<script src="${APP_URL}/widget.js" data-org="${s.org.slug}" data-mode="inline"></script>`}</pre><p>Add your website below first. Browsers then allow the form only on those websites.</p><Form action={saveOrigins} submit="Save websites" tone="plain"><label>Your websites, one per line<small>Only these can show the form and receive the “choices saved” signal</small><textarea name="origins" defaultValue={s.org.allowed_origins.join('\n')} placeholder="https://www.example.in" /></label></Form></div>
    <div className="card"><h2>API keys</h2><p>Use keys only on your server. Never put one in an app or web page.</p><Table empty="No keys." head={['Name', 'Starts with', 'Last used', '']} rows={keys.map(k => [k.name, <code key="p">{k.prefix}…</code>, when(k.last_used_at), k.revoked_at ? <span key="r" className="tag">Revoked</span> : <Form key="r" action={revokeKey} submit="Revoke" tone="danger" confirm="Systems using this key will stop working. Continue?" hidden={{ id: k.id }} />])} /><hr /><Form action={createKey} submit="Create key" clear><label>Name<input name="name" required maxLength={80} placeholder="Website server" /></label></Form>
      <h3 style={{ marginTop: 16 }}>Check before you use someone’s data</h3><pre>{`curl ${APP_URL}/api/v1/consents/check \\
  -H "Authorization: Bearer YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"contact":"person@example.com","purpose":"marketing"}'

{"allowed":false,"reason":"consent_withdrawn"}`}</pre><p>The full guide is in <code>docs/API.md</code>.</p></div>
    <div className="card"><h2>Webhooks</h2><p>We tell your systems when consent changes, a request arrives or someone must be erased.</p><Table empty="No webhooks." head={['Address', '']} rows={hooks.map(h => [<code key="u">{h.url}</code>, <Form key="d" action={removeWebhook} submit="Remove" tone="danger" confirm="Remove this webhook?" hidden={{ id: h.id }} />])} /><hr /><Form action={addWebhook} submit="Add webhook" clear><label>Address<input name="url" type="url" required placeholder="https://api.example.in/privacy-events" /></label></Form>{failed.length > 0 && <><h3 style={{ marginTop: 14 }}>Not delivered yet</h3><Table empty="" head={['Event', 'Tries', 'Problem', 'Created']} rows={failed.map(f => [f.event, f.attempts, f.last_error, when(f.created_at)])} /></>}</div></>
}
