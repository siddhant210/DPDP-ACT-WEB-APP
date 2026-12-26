import { notFound } from 'next/navigation'
import { withOrg } from '@/lib/db'
import { peopleOf, portalOrg, visitor } from '@/lib/portal'
import { Receipt, receiptData } from '@/components/receipt'
export default async function P({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, org = await portalOrg(slug), v = await visitor(org)
  if (!v || !/^[0-9a-f-]{36}$/.test(id)) notFound()
  const d = await withOrg(org.id, async tx => { const r = await receiptData(tx, org.id, id); return r && (await peopleOf(tx, org.id, v)).some(p => p.id === r.person.id) ? r : null })
  if (!d) notFound()
  return <main className="wrap" style={{ maxWidth: 700 }}><Receipt d={d} /></main>
}
