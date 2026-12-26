import 'server-only'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_NAME, APP_URL, COMPANY } from './config'
import { sha256 } from './crypto'
import { control } from './db'

export const DOCS = {
  terms: 'Terms of Service', dpa: 'Data Processing Agreement', privacy: 'Privacy Policy', subprocessors: 'Sub-processor list', 'vendor-agreement': 'Vendor data agreement (template for your vendors)',
} as const
export type Doc = keyof typeof DOCS
/** Change this whenever terms.md or dpa.md changes. Businesses are then asked to accept again. */
export const LEGAL_VERSION = '1.0'
export const MUST_ACCEPT: Doc[] = ['terms', 'dpa']

export function document(doc: Doc) {
  const values: Record<string, string> = { PRODUCT: APP_NAME, SITE: APP_URL, VERSION: LEGAL_VERSION, COMPANY: COMPANY.name || '[YOUR COMPANY LEGAL NAME]', COMPANY_ADDRESS: COMPANY.address || '[YOUR ADDRESS]',
    COMPANY_NUMBER: COMPANY.cin || '[YOUR REGISTRATION NUMBER]', COMPANY_EMAIL: COMPANY.email || '[YOUR PRIVACY EMAIL]', COURT_CITY: COMPANY.city || '[YOUR CITY]' }
  return readFileSync(join(process.cwd(), 'legal', `${doc}.md`), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => values[k] ?? `[${k}]`)
}
export async function hasAccepted(orgId: string) {
  return (await control.one('SELECT count(DISTINCT document) AS n FROM agreement_acceptances WHERE org_id = $1 AND version = $2', [orgId, LEGAL_VERSION]))!.n === MUST_ACCEPT.length
}
/** Stores the exact text that was accepted, who accepted it, when, and from where. */
export async function acceptAgreements(orgId: string, userId: string, name: string, title: string, ip: string) {
  for (const d of MUST_ACCEPT) {
    const content = document(d)
    await control.rows('INSERT INTO agreement_acceptances (org_id, user_id, signatory_name, signatory_title, document, version, content_sha256, content, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [orgId, userId, name, title, d, LEGAL_VERSION, sha256(content), content, ip])
  }
}
