import './globals.css'
import type { Metadata } from 'next'
import { APP_NAME } from '@/lib/config'

export const dynamic = 'force-dynamic' // the security policy uses a new nonce on every request
export const metadata: Metadata = { title: { default: `${APP_NAME}: consent and privacy requests`, template: `%s · ${APP_NAME}` }, description: 'Consent, notices, privacy requests and breach records for businesses in India.', icons: '/icon.svg' }
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
