import { notFound } from 'next/navigation'
import { document, DOCS, type Doc } from '@/lib/legal'
import { Markdown } from '@/components/markdown'
import { PrintButton } from '@/components/form'
export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params
  if (!Object.hasOwn(DOCS, doc)) notFound()
  return <main className="wrap" style={{ maxWidth: 780 }}><div className="card"><Markdown text={document(doc as Doc)} /><PrintButton label="Print or save as PDF" /></div></main>
}
