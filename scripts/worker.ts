// Sends messages and webhooks, and runs retention. Run exactly like the web server, as its own process.
import { loadEnv } from './env'
loadEnv()
const { tick } = await import('../src/lib/domain/jobs')
const { assertProductionConfig } = await import('../src/lib/config')
assertProductionConfig()
let stop = false
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stop = true })
do {
  try { await tick() } catch (e) { console.error('worker error', e instanceof Error ? e.message : e) }
  if (process.argv.includes('--once')) break
  await new Promise(r => setTimeout(r, 15_000))
} while (!stop)
process.exit(0)
