import type { Row } from '@/lib/db'
import { Form } from '@/components/form'
import { saveBreach } from '../actions'
const local = (d?: string | Date | null) => d ? new Date(new Date(d).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16) : ''
export function BreachForm({ b }: { b?: Row }) {
  const area = (n: string, l: string, hint?: string) => <label>{l}{hint && <small>{hint}</small>}<textarea name={n} defaultValue={b?.[n]} maxLength={4000} required={n === 'nature'} /></label>
  return <Form action={saveBreach} submit={b ? 'Save' : 'Record breach and start the clock'} hidden={b ? { id: b.id } : undefined}>
    <label>Short title<input name="title" defaultValue={b?.title} required maxLength={200} /></label>
    <div className="grid"><label>When you became aware (IST)<input type="datetime-local" name="aware_at" defaultValue={local(b?.aware_at)} required /></label><label>When it happened (IST)<input type="datetime-local" name="occurred_at" defaultValue={local(b?.occurred_at)} /></label></div>
    {area('nature', 'What happened', 'Do not write names of affected people here')}
    {b && <>{area('extent', 'How much data and how many people')}<label>Where<input name="location" defaultValue={b.location} maxLength={1000} /></label>{area('impact', 'What it may mean for people')}{area('mitigation', 'What you did or will do to reduce harm')}{area('safety_steps', 'What people can do to protect themselves')}{area('cause', 'Events, circumstances and reasons')}{area('prevention', 'Who caused it, if known, and how you will prevent it')}<label>Board reference number<input name="board_reference" defaultValue={b.board_reference} maxLength={200} /></label></>}
  </Form>
}
