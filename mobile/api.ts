import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'

export const SITE: string = Constants.expoConfig?.extra?.apiUrl
let token: string | null = null
export async function restore() { token = await SecureStore.getItemAsync('token'); return !!token }
export async function remember(t: string | null) { token = t; if (t) await SecureStore.setItemAsync('token', t, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }); else await SecureStore.deleteItemAsync('token') }
export class ApiError extends Error { constructor(message: string, public status: number) { super(message) } }

export async function call<T>(path: string, body?: object): Promise<T> {
  let r: Response
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20_000)
  try {
    r = await fetch(`${SITE}/api/mobile/${path}`, { method: body ? 'POST' : 'GET', signal: stop.signal, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  } catch { throw new ApiError('No connection. Check your internet and try again.', 0) } finally { clearTimeout(timer) }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(j.error ?? 'Something went wrong.', r.status)
  return j
}
export interface Home { organisation: string; slug: string; name: string; role: string; counts: { people: number; open_requests: number; late_requests: number; open_breaches: number; guardian_checks: number } }
export interface Item { id: string; ref: string; kind: string; status: string; due_at: string; closed_at: string | null }
export interface Detail extends Item { person: string; details: string; answer: string | null }
export interface Breach { id: string; ref: string; title: string; due_at: string; board_initial_at: string | null; board_detailed_at: string | null; principals_notified_at: string | null; closed_at: string | null }
