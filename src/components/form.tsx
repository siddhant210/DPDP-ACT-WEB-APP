'use client'
import { startTransition, useActionState, useEffect, useRef } from 'react'

export interface Result { error?: string; ok?: string; secret?: string; link?: string; step?: string }
export type Action = (prev: Result, form: FormData) => Promise<Result>

/** Keeps what was typed if there is an error, and announces the result to screen readers. */
export function Form({ action, submit, tone, confirm, clear, hidden, children, className }: {
  action: Action; submit: string; tone?: 'plain' | 'danger'; confirm?: string; clear?: boolean; hidden?: Record<string, string>; children?: React.ReactNode; className?: string
}) {
  const [state, dispatch, busy] = useActionState(action, {})
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => { if (clear && state.ok) ref.current?.reset() }, [state, clear])
  return (
    <form ref={ref} className={className} onSubmit={e => {
      e.preventDefault()
      if (confirm && !window.confirm(confirm)) return
      const data = new FormData(e.currentTarget)
      startTransition(() => dispatch(data))
    }}>
      {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div aria-live="polite">
        {state.error && <p className="msg bad">{state.error}</p>}
        {state.ok && <p className="msg good">{state.ok}</p>}
        {state.secret && <p className="msg warn">Copy this now. It is shown only once:<br /><code>{state.secret}</code></p>}
        {state.link && <p><a className="btn" href={state.link}>Continue to payment</a></p>}
      </div>
      <button disabled={busy} className={tone}>{busy ? 'Please wait…' : submit}</button>
    </form>
  )
}

/** Asks for the login details first, and the authenticator code only when needed. */
export function LoginForm({ action }: { action: Action }) {
  const [state, dispatch, busy] = useActionState(action, {})
  const code = state.step === 'code'
  return (
    <form onSubmit={e => { e.preventDefault(); const d = new FormData(e.currentTarget); startTransition(() => dispatch(d)) }}>
      <label>Email<input name="email" type="email" autoComplete="username" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {code && <label>6-digit code from your authenticator app<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus /></label>}
      <div aria-live="polite">{state.error && <p className="msg bad">{state.error}</p>}</div>
      <button disabled={busy}>{busy ? 'Please wait…' : 'Log in'}</button>
    </form>
  )
}

export function PrintButton({ label }: { label: string }) { return <button className="noprint" onClick={() => window.print()}>{label}</button> }

/** Tells the business's own page (if it opened this window) that choices changed. Only its approved origins can hear it. */
export function TellOpener({ origins, receipt }: { origins: string[]; receipt: string | null }) {
  const to = origins.join(' ')
  useEffect(() => {
    const page: Window | null = window.parent !== window ? window.parent : window.opener
    if (receipt && page) for (const o of to.split(' ').filter(Boolean)) page.postMessage({ type: 'consent.updated', receipt }, o)
  }, [to, receipt])
  useEffect(() => { // inside another website, the frame grows to fit
    if (window.parent === window) return
    const tell = () => { for (const o of to.split(' ').filter(Boolean)) window.parent.postMessage({ type: 'consent.height', height: document.body.scrollHeight + 8 }, o) }
    const w = new ResizeObserver(tell); w.observe(document.body); tell()
    return () => w.disconnect()
  }, [to])
  return null
}
export function LangPicker({ value, options, label }: { value: string; options: [string, string][]; label: string }) {
  return <label style={{ minWidth: 170, margin: 0 }}>{label}<select value={value} onChange={e => { const u = new URL(location.href); u.searchParams.set('lang', e.target.value); location.href = u.href }}>{options.map(([v, n]) => <option key={v} value={v} lang={v}>{n}</option>)}</select></label>
}
