'use client'
import { useState } from 'react'
import { Form, type Action } from './form'

/** Shows new recovery codes once, and does not let people pass without saying they saved them. */
export function CodesForm({ action, submit, children, tone }: { action: Action; submit: string; children: React.ReactNode; tone?: 'plain' }) {
  const [codes, setCodes] = useState<string[] | null>(null), [copied, setCopied] = useState(false)
  if (!codes) return <Form action={async (p, f) => { const r = await action(p, f); if (r.codes) setCodes(r.codes); return r }} submit={submit} tone={tone}>{children}</Form>
  const all = codes.join('\n')
  return <div role="status"><h3>Save your recovery codes</h3><p>If you lose your phone, one of these codes lets you log in. Each works once. They are shown only now.</p>
    <ul className="codes">{codes.map(c => <li key={c}><code>{c}</code></li>)}</ul>
    <div className="row"><button type="button" className="plain" onClick={() => navigator.clipboard.writeText(all).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button>
      <a className="btn plain" download="recovery-codes.txt" href={`data:text/plain,${encodeURIComponent(all)}`}>Download</a><a className="btn" href="/app">I have saved them</a></div></div>
}
