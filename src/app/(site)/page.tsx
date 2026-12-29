import { BellRing, Check, ClipboardCheck, Code, Database, FileCheck2, Inbox, ShieldAlert, Timer, Undo2, Users } from 'lucide-react'
import Link from 'next/link'
import { APP_NAME, COMPANY, PLANS } from '@/lib/config'
import { INDUSTRIES } from '@/lib/templates'

const FEATURES: [typeof Check, string, string][] = [
  [BellRing, 'Notices and consent', 'A plain notice with a separate choice for every purpose. Nothing is ticked in advance.'], [FileCheck2, 'Proof you can show', 'Every choice is stored with the exact notice, language and time, in a history that shows any tampering.'],
  [Undo2, 'Easy withdrawal', 'People withdraw on the same page. Your vendors are told to stop, and must confirm.'], [Inbox, 'Privacy requests', 'Access, correction, erasure, nomination and grievances, each with a due date.'],
  [Users, 'Children', 'Guardian checks, with tracking and advertising blocked.'], [ShieldAlert, 'Breach response', 'A 72-hour clock, draft Board reports and notices to affected people.'],
  [Timer, 'Retention', 'Warnings before erasure, legal hold and vendor confirmations.'], [ClipboardCheck, 'Vendors and assessments', 'Contracts, impact assessments, audits and a security checklist.'],
  [Database, 'Data map', 'See what data you hold, where, and what your notice misses.'], [Code, 'Connect your systems', 'An API, signed webhooks, and the consent form inside your website.'],
]
const STEPS = [['Choose your industry', 'You get ready purposes and a notice. Change the words to match what you do.'], ['Share one link or QR code', 'People read the notice in their language and choose for themselves.'], ['Answer and prove', 'Requests, withdrawals and breaches arrive in one place, each with its due date.']]
/** A small picture of the real consent page. It is decoration, so screen readers skip it. */
const Sample = () => <div className="sample" aria-hidden><div className="row between"><b>Asha Clinic</b><span className="tag">हिन्दी · English</span></div><p className="muted">We ask your permission for</p>
  {[['Medical care', 'Name, health records', true], ['Reminders', 'Mobile number', true], ['Offers and marketing', 'Email', false]].map(([n, d, on]) => <div className="pick" key={n as string}><span className={`box ${on ? 'on' : ''}`}>{on && <Check size={14} strokeWidth={3.5} />}</span><span><b>{n}</b><small>{d}</small></span></div>)}
  <span className="btn wide">Save my choices</span><p className="stamp"><Check size={16} strokeWidth={3} /> Receipt saved, with notice version and time</p></div>
export default function Home() {
  return <main>
    <section className="hero"><div className="in"><div><h1>Ask for consent properly. Prove it later.</h1><p>{APP_NAME} helps businesses in India run notices, consent, privacy requests and breach records under the Digital Personal Data Protection Act, 2023.</p><p className="row"><Link className="btn big" href="/signup">Start free for 14 days</Link><Link className="btn big plain" href="/login">Log in</Link></p></div><Sample /></div></section>
    <section className="band"><h2>How it works</h2><ol className="steps">{STEPS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ol></section>
    <section className="band"><h2>What you can do</h2><div className="features">{FEATURES.map(([Icon, t, d]) => <div key={t}><Icon size={24} aria-hidden /><div><h3>{t}</h3><p>{d}</p></div></div>)}</div></section>
    <section className="band"><h2>Ready templates</h2><p className="row">{Object.values(INDUSTRIES).map(i => <span className="tag" key={i.name}>{i.name}</span>)}</p></section>
    <section className="band"><h2>Plans</h2><div className="plans">{Object.entries(PLANS).map(([k, p]) => <div className="card" key={k}><h3>{p.name}</h3><b className="price">{p.price === null ? 'Talk to us' : p.price ? `₹${(p.price / 100).toLocaleString('en-IN')}` : '₹0'}</b><p className="muted">{p.price ? 'a year, plus GST. ' : ''}{p.price === null ? 'For large organisations' : `Up to ${p.people.toLocaleString('en-IN')} people`}</p>{p.price === null ? COMPANY.email && <a className="btn plain wide" href={`mailto:${COMPANY.email}`}>Email us</a> : <Link className={`btn wide ${k === 'trial' ? '' : 'plain'}`} href="/signup">Start free</Link>}</div>)}</div></section>
  </main>
}
