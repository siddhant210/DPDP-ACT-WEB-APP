// Applies db/migrations in order. Uses DATABASE_OWNER_URL (never given to the web app).
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import { loadEnv } from './env'
loadEnv()

export async function migrate(ownerUrl: string, appPassword: string) {
  const db = new pg.Client({ connectionString: ownerUrl })
  await db.connect()
  try {
    await db.query('SELECT pg_advisory_lock(727274)')
    const role = await db.query("SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = 'dpdp_app'")
    if (!role.rowCount) await db.query('CREATE ROLE dpdp_app LOGIN NOSUPERUSER NOBYPASSRLS')
    else if (role.rows[0].unsafe) throw new Error('Role dpdp_app must not be a superuser or bypass row-level security')
    await db.query(`ALTER ROLE dpdp_app PASSWORD ${pg.escapeLiteral(appPassword)}`)
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map(r => r.name))
    const dir = new URL('../db/migrations/', import.meta.url)
    for (const name of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue
      await db.query('BEGIN')
      try {
        await db.query(await readFile(new URL(name, dir), 'utf8'))
        await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name])
        await db.query('COMMIT')
        console.log('applied', name)
      } catch (e) { await db.query('ROLLBACK'); throw e }
    }
  } finally { await db.end() }
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  const owner = process.env.DATABASE_OWNER_URL, app = process.env.DATABASE_URL
  if (!owner || !app) throw new Error('Set DATABASE_OWNER_URL and DATABASE_URL')
  const password = decodeURIComponent(new URL(app).password)
  if (!password) throw new Error('DATABASE_URL needs a password for dpdp_app')
  await migrate(owner, password)
  console.log('database is up to date')
}
