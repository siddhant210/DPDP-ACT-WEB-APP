export function loadEnv() {
  try { process.loadEnvFile('.env') } catch { /* production sets real environment variables */ }
}
