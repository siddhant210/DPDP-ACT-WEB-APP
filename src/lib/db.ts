import 'server-only'
import pg from 'pg'

pg.types.setTypeParser(20, Number) // bigint counters and amounts stay well below 2^53
pg.types.setTypeParser(1082, v => v) // keep dates as YYYY-MM-DD

const g = globalThis as unknown as { pool?: pg.Pool }
export const pool = () => (g.pool ??= new pg.Pool({
  connectionString: process.env.DATABASE_URL, max: 15, statement_timeout: 20_000, idle_in_transaction_session_timeout: 30_000,
}))

export type Row = Record<string, any>
export interface Tx {
  rows<T = Row>(sql: string, args?: unknown[]): Promise<T[]>
  one<T = Row>(sql: string, args?: unknown[]): Promise<T | undefined>
}
const wrap = (c: pg.Pool | pg.PoolClient): Tx => ({
  rows: async (sql, args) => (await c.query(sql, args)).rows,
  one: async (sql, args) => (await c.query(sql, args)).rows[0],
})

/** Control-plane queries only. Tenant tables return nothing here because no organisation is set. */
export const control: Tx = {
  rows: (s, a) => wrap(pool()).rows(s, a),
  one: (s, a) => wrap(pool()).one(s, a),
}

/** Runs one transaction in which the database only shows this organisation's rows. */
export async function withOrg<T>(orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const c = await pool().connect()
  let broken: Error | undefined
  try {
    await c.query('BEGIN')
    await c.query("SELECT set_config('app.org_id', $1, true)", [orgId])
    const out = await fn(wrap(c))
    await c.query('COMMIT')
    return out
  } catch (e) {
    await c.query('ROLLBACK').catch(err => { broken = err })
    throw e
  } finally { c.release(broken) }
}

export interface Actor { type: 'staff' | 'principal' | 'guardian' | 'api' | 'system'; id: string }
/** Never put names, contacts or free text in details: this log can never be erased. */
export async function audit(tx: Tx, orgId: string, actor: Actor, action: string, subject: string, details: object = {}) {
  await tx.rows('INSERT INTO audit_log (org_id, actor_type, actor_id, action, subject, details) VALUES ($1,$2,$3,$4,$5,$6)',
    [orgId, actor.type, actor.id, action, subject, details])
}
