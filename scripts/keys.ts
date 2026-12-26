import { randomBytes } from 'node:crypto'
console.log(`ENCRYPTION_KEY=${randomBytes(32).toString('base64')}\nHASH_KEY=${randomBytes(32).toString('base64')}`)
