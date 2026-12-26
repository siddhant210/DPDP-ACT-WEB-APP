import { redirect } from 'next/navigation'
import { Form } from '@/components/form'
import { requireStaff } from '@/lib/auth'
import { hasAccepted } from '@/lib/legal'
import { acceptLatest } from '../app/actions'
export default async function P() {
  const s = await requireStaff()
  if (await hasAccepted(s.orgId)) redirect('/app')
  return <main className="wrap narrow"><div className="card"><h1>Our agreements have changed</h1>{s.role === 'owner' ? <><p>Please read the new <a href="/legal/terms" target="_blank">Terms of Service</a> and <a href="/legal/dpa" target="_blank">Data Processing Agreement</a>.</p><Form action={acceptLatest} submit="Accept for my business"><label>Your job title<input name="title" required maxLength={100} /></label></Form></> : <p>The owner of {s.org.name} must accept the new agreements before the team can continue.</p>}</div></main>
}
