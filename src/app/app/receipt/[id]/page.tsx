import { notFound } from 'next/navigation'
import { z } from 'zod'
import { requireStaff } from '@/lib/auth'
import { withOrg } from '@/lib/db'
import { Receipt, receiptData } from '@/components/receipt'
export default async function P({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff('handle'), { id } = await params
  const d = z.uuid().safeParse(id).success ? await withOrg(s.orgId, tx => receiptData(tx, s.orgId, id)) : null
  return d ? <Receipt d={d} /> : notFound()
}
