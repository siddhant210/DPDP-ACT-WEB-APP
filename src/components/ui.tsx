export const when = (d: Date | string | null) => d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '–'
export const day = (d: Date | string | null) => d ? new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }) : '–'
export function Due({ at, done }: { at: Date | string; done?: boolean }) {
  const h = (new Date(at).getTime() - Date.now()) / 3600_000
  if (done) return <span className="tag good">Done</span>
  return <span className={`tag ${h < 0 ? 'bad' : h < 120 ? 'warn' : ''}`}>{h < 0 ? `Late by ${span(-h)}` : `${span(h)} left`}</span>
}
const span = (h: number) => h < 72 ? `${Math.ceil(h)} hours` : `${Math.floor(h / 24)} days`
export function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>
  return <div className="scroll"><table className="stack"><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={head[j]}>{c}</td>)}</tr>)}</tbody></table></div>
}
