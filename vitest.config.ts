import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig({
  resolve: { alias: { 'server-only': at('./tests/empty.ts'), '@': at('./src') } },
  test: { include: ['tests/**/*.test.ts'], globalSetup: './tests/setup.ts', testTimeout: 20_000 },
})
