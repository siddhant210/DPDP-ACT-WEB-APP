'use client'
import Link from 'next/link'
import { startTransition, useActionState, useState } from 'react'
import type { Action } from './form'
import { Password } from './password'

/** Asks for the login details first, and the authenticator code only when needed. */
export function LoginForm({ action }: { action: Action }) {
  const [state, dispatch, busy] = useActionState(action, {}), [lost, setLost] = useState(false)
  const code = state.step === 'code'
  return <form onSubmit={e => { e.preventDefault(); const d = new FormData(e.currentTarget); startTransition(() => dispatch(d)) }}>
    <div hidden={code}><label>Email<input name="email" type="email" autoComplete="username" required /></label>
      <Password aside={<Link href="/forgot">Forgot password?</Link>} /></div>
    {code && (lost ? <label key="lost">Recovery code<small>One of the codes you saved when you turned on two-step login. Each works once.</small><input name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="ABCDE-FGHJK" required autoFocus /></label>
      : <label key="app">6-digit code<small>Open Google Authenticator (or the app you scanned the QR code with) on your phone and type the code it shows for this account. We do not send this code by email or SMS.</small><input className="otp" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus /></label>)}
    <div aria-live="polite">{state.error && <p className="msg bad">{state.error}</p>}</div>
    <button className="wide" disabled={busy}>{busy ? 'Please wait…' : 'Log in'}</button>
    {code && <p className="under"><button type="button" className="link" onClick={() => setLost(!lost)}>{lost ? 'Use my authenticator app' : 'Lost your phone? Use a recovery code'}</button></p>}
  </form>
}
