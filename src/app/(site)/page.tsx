import Link from 'next/link'
import { APP_NAME, PLANS } from '@/lib/config'
import { INDUSTRIES } from '@/lib/templates'

const FEATURES = [
  ['Notices and consent', 'A plain notice with a separate choice for every purpose. Nothing is ticked in advance.'], ['Proof you can show', 'Every choice is stored with the exact notice, language and time, in a history that shows any tampering.'],
  ['Easy withdrawal', 'People withdraw on the same page. Your vendors are told to stop, and must confirm.'], ['Privacy requests', 'Access, correction, erasure, nomination and grievances, each with a due date.'],
  ['Children', 'Guardian checks, with tracking and advertising blocked.'], ['Breach response', 'A 72-hour clock, draft Board reports and notices to affected people.'],
  ['Retention', 'Warnings before erasure, legal hold and vendor confirmations.'], ['Vendors and assessments', 'Contracts, impact assessments, audits and a security checklist.'], ['Data map', 'See what data you hold, where, and what your notice misses.'], ['Connect your systems', 'An API, signed webhooks, and the consent form inside your website.'],
]
export default function Home() {
  return <main className="wrap">
    <div className="hero"><h1>Ask for consent properly. Prove it later.</h1><p style={{ maxWidth: '58ch', fontSize: '1.12rem' }}>{APP_NAME} helps businesses in India run notices, consent, privacy requests and breach records under the Digital Personal Data Protection Act, 2023.</p><Link className="btn" href="/signup">Start free for 14 days</Link></div>
    <div className="grid tiles">{FEATURES.map(([t, d]) => <div className="tile" key={t}><h3>{t}</h3><span className="muted">{d}</span></div>)}</div>
    <h2>Ready templates</h2><p className="row">{Object.values(INDUSTRIES).map(i => <span className="tag" key={i.name}>{i.name}</span>)}</p>
    <h2>Plans</h2>
    <div className="grid tiles">{Object.values(PLANS).map(p => <div className="tile" key={p.name}><h3>{p.name}</h3><b>{p.price === null ? 'Talk to us' : p.price ? `₹${(p.price / 100).toLocaleString('en-IN')}` : '₹0'}</b><span className="muted">{p.price ? 'a year, plus GST. ' : ''}{p.price === null ? 'For large organisations' : `Up to ${p.people.toLocaleString('en-IN')} people`}</span></div>)}</div>
  </main>
}
