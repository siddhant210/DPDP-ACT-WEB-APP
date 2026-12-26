import { UserError } from './errors'

export interface Contact { kind: 'email' | 'mobile'; value: string }
/** Turns what a person types into one canonical form, so the same person always matches. */
export function parseContact(input: string): Contact {
  const s = input.trim()
  if (s.includes('@')) {
    if (s.length > 254 || !/^[^\s@<>(),;:"\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)) throw new UserError('Enter a valid email address.')
    return { kind: 'email', value: s.toLowerCase() }
  }
  const plus = s.startsWith('+')
  let d = s.replace(/[\s()-]/g, '').replace(/^\+/, '')
  if (!/^\d+$/.test(d)) throw new UserError('Enter a valid email address or mobile number.')
  if (!plus) {
    d = d.replace(/^0/, '')
    if (d.length === 10) d = '91' + d
  }
  if (d.startsWith('91') ? !/^91[6-9]\d{9}$/.test(d) : !(plus && /^[1-9]\d{7,14}$/.test(d)))
    throw new UserError('Enter a valid mobile number. Outside India, start with + and the country code.')
  return { kind: 'mobile', value: '+' + d }
}
export const mask = (c: string) => c.includes('@') ? c.replace(/^(.)[^@]*/, '$1•••') : c.slice(0, 3) + '••••••' + c.slice(-3)
