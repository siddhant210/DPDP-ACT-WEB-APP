/** Renders our own agreement files: headings, lists, tables, bold and paragraphs. */
const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/).map((x, i) => x.startsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : x)
export function Markdown({ text }: { text: string }) {
  return <>{text.trim().split(/\n{2,}/).map((b, i) => {
    const lines = b.split('\n')
    if (b.startsWith('# ')) return <h1 key={i}>{b.slice(2)}</h1>
    if (b.startsWith('## ')) return <h2 key={i} style={{ marginTop: 24 }}>{b.slice(3)}</h2>
    if (b.startsWith('- ')) return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>
    if (b.startsWith('|')) { const rows = lines.filter(l => !/^\|[-| ]+\|$/.test(l)).map(l => l.split('|').slice(1, -1).map(c => c.trim()))
      return <div className="scroll" key={i}><table><thead><tr>{rows[0].map((c, j) => <th key={j}>{c}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody></table></div> }
    return <p key={i}>{inline(lines.join(' '))}</p>
  })}</>
}
