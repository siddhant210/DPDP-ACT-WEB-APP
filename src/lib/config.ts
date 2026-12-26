import 'server-only'

const env = process.env
export const isProd = env.NODE_ENV === 'production' && env.ALLOW_INSECURE_LOCAL !== 'true'
export const APP_URL = (env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')
export const APP_NAME = env.APP_NAME ?? 'ConsentDesk'
export const REQUIRE_MFA = env.REQUIRE_MFA !== 'false'
export const MESSAGE_MODE = env.MESSAGE_MODE ?? 'live'
export const PLATFORM_ADMINS = (env.PLATFORM_ADMIN_EMAILS ?? '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean)

/** Your own company's details. They are printed into every agreement. */
export const COMPANY = {
  name: env.COMPANY_LEGAL_NAME ?? '',
  address: env.COMPANY_ADDRESS ?? '',
  cin: env.COMPANY_REGISTRATION_NO ?? '',
  email: env.COMPANY_PRIVACY_EMAIL ?? '',
  city: env.COMPANY_COURT_CITY ?? '',
}
export const companyComplete = Object.values(COMPANY).every(Boolean)

/** Prices are in paise per year, before GST. Change them here only. */
export const PLANS = {
  trial: { name: 'Free trial', price: 0, people: 100 },
  starter: { name: 'Starter', price: 1_199_900, people: 2_000 },
  growth: { name: 'Growth', price: 4_799_900, people: 25_000 },
  enterprise: { name: 'Enterprise', price: null, people: Number.MAX_SAFE_INTEGER },
} as const
export type Plan = keyof typeof PLANS

/** Stops a production server from starting with unsafe settings. */
export function assertProductionConfig() {
  if (!isProd) return
  const problems: string[] = []
  for (const k of ['DATABASE_URL', 'ENCRYPTION_KEY', 'HASH_KEY', 'APP_URL']) if (!env[k]) problems.push(`${k} is missing`)
  if (!APP_URL.startsWith('https://')) problems.push('APP_URL must use https')
  if (MESSAGE_MODE !== 'live') problems.push('MESSAGE_MODE must be live')
  if (!env.SMTP_URL || !env.MAIL_FROM) problems.push('SMTP_URL and MAIL_FROM are missing')
  if (!companyComplete) problems.push('COMPANY_* details are missing, so agreements would be invalid')
  if (env.TRUSTED_PROXY_HOPS === undefined) problems.push('TRUSTED_PROXY_HOPS is missing (number of proxies in front of the app)')
  if (env.DATABASE_OWNER_URL) problems.push('DATABASE_OWNER_URL must not be given to the web server')
  if (problems.length) throw new Error('Unsafe configuration:\n- ' + problems.join('\n- '))
}
