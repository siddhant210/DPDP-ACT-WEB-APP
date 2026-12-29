'use client'
import { Eye, EyeOff } from 'lucide-react'
import { useId, useState } from 'react'

/** A password box with an eye button. Pass isNew for a new password, to show how many characters are still needed. */
export function Password({ name = 'password', label = 'Password', isNew, aside }: { name?: string; label?: string; isNew?: boolean; aside?: React.ReactNode }) {
  const id = useId(), [shown, setShown] = useState(false), [n, setN] = useState(0)
  return <div className="field">
    <div className="row between"><label htmlFor={id}>{label}</label>{aside}</div>
    <div className="secret">
      <input id={id} name={name} type={shown ? 'text' : 'password'} required maxLength={200} minLength={isNew ? 12 : undefined} autoComplete={isNew ? 'new-password' : 'current-password'}
        autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={isNew ? id + 'h' : undefined} onChange={isNew ? e => setN(e.target.value.length) : undefined} />
      <button type="button" className="eye" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>{shown ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}</button>
    </div>
    {isNew && <small id={id + 'h'} className={n >= 12 ? 'ok' : ''}>{n >= 12 ? '✓ Long enough' : n ? `${12 - n} more character${n === 11 ? '' : 's'} needed` : 'At least 12 characters. A short sentence works well.'}</small>}
  </div>
}
