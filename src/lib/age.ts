/** Age in whole years on today's date in India. Birth is YYYY-MM-DD. */
export function ageOf(birth: string, now = new Date()) {
  const today = new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)
  return Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0)
}
export const plausibleBirth = (birth: string, now = new Date()) => { const a = ageOf(birth, now); return a >= 0 && a <= 120 }
