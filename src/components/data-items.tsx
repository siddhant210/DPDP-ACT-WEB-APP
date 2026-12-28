'use client'
import { useRef, useState } from 'react'
import { findPersonalData } from '@/lib/datamap'
/** The headings are checked inside the browser and are never sent anywhere. */
export function DataItems({ value }: { value?: string[] }) {
  const box = useRef<HTMLInputElement>(null), [found, setFound] = useState<string[]>()
  return <><label>Personal data kept here<small>Separate with commas. Use the same words as in your purposes.</small><input name="data_items" ref={box} defaultValue={value?.join(', ')} required maxLength={2000} /></label>
    <details><summary>Find it from a spreadsheet or database</summary><label>Paste only the column headings<small>Not the rows. This check happens in your browser. Nothing is sent.</small><textarea maxLength={20000} onChange={e => setFound(e.target.value.trim() ? findPersonalData(e.target.value) : undefined)} /></label>
      <div aria-live="polite">{found && (found.length ? <p>Likely personal data: <b>{found.join(', ')}</b> <button type="button" className="plain" onClick={() => { const have = box.current!.value.split(',').map(x => x.trim()).filter(Boolean); box.current!.value = [...have, ...found.filter(f => !have.some(h => h.toLowerCase() === f.toLowerCase()))].join(', ') }}>Add these</button></p> : <p>Nothing recognised. Check the headings yourself too.</p>)}</div></details></>
}
