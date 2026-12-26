// Creates a fresh database for each run on the server named in DATABASE_OWNER_URL. Never touches the main database.
import pg from 'pg'
import { randomBytes } from 'node:crypto'
import { migrate } from '../scripts/migrate'
import { loadEnv } from '../scripts/env'

export default async function setup() {
  loadEnv()
  const owner = new URL(process.env.DATABASE_OWNER_URL!), app = new URL(process.env.DATABASE_URL!)
  const name = `dpdp_test_${randomBytes(4).toString('hex')}`
  const admin = new pg.Client({ connectionString: owner.href })
  await admin.connect()
  await admin.query(`CREATE DATABASE ${name}`)
  owner.pathname = app.pathname = '/' + name
  await migrate(owner.href, decodeURIComponent(app.password))
  Object.assign(process.env, { DATABASE_URL: app.href, TEST_OWNER_URL: owner.href, MESSAGE_MODE: 'log', ENCRYPTION_KEY: randomBytes(32).toString('base64'), HASH_KEY: randomBytes(32).toString('base64') })
  return async () => { await admin.query(`DROP DATABASE ${name} WITH (FORCE)`); await admin.end() }
}
