// Checks every organisation's history. Run it on a schedule and keep the output somewhere separate:
// the printed fingerprints prove the history up to this moment.
import pg from 'pg'
import { loadEnv } from './env'
loadEnv()
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
let bad = 0
for (const { id, slug } of (await db.query('SELECT id, slug FROM organisations ORDER BY slug')).rows) {
  await db.query("SELECT set_config('app.org_id', $1, false)", [id])
  const problems = (await db.query('SELECT problem FROM verify_history($1)', [id])).rows
  const head = (await db.query('SELECT seq, hash FROM audit_log WHERE org_id = $1 ORDER BY seq DESC LIMIT 1', [id])).rows[0]
  console.log(`${new Date().toISOString()} ${slug} ${problems.length ? 'CHANGED' : 'ok'} seq=${head?.seq} hash=${head?.hash}`)
  for (const p of problems) console.log('  ', p.problem)
  bad += problems.length
}
await db.end()
process.exit(bad ? 1 : 0)
