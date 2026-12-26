import { audit, withOrg } from '@/lib/db'
import { peopleOf, portalOrg, visitor } from '@/lib/portal'
import { accessSummary } from '@/lib/domain/requests'
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const org = await portalOrg((await params).slug), v = await visitor(org), id = new URL(req.url).searchParams.get('for')
  if (!v) return new Response('Please sign in again.', { status: 401 })
  const s = await withOrg(org.id, async tx => {
    if (!(await peopleOf(tx, org.id, v)).some(p => p.id === id)) return null
    await audit(tx, org.id, { type: 'principal', id: id! }, 'access.self_service', `principal:${id}`)
    return accessSummary(tx, org.id, id!)
  })
  return s ? new Response(JSON.stringify({ organisation: org.legal_name, note: 'This covers what this consent system holds. For other records, send an access request.', ...s }, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="my-data.json"' } }) : new Response('Not found', { status: 404 })
}
