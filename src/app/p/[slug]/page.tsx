import { withOrg, type Row } from '@/lib/db'
import { decrypt, open } from '@/lib/crypto'
import { mask } from '@/lib/contact'
import { peopleOf, portalOrg, visitor } from '@/lib/portal'
import { isRtl, LANGUAGES, translator } from '@/lib/i18n'
import { latestNotice, type NoticeContent, type NoticePurpose } from '@/lib/domain/notice'
import { currentConsents } from '@/lib/domain/consent'
import { reveal } from '@/lib/domain/principals'
import { smsEnabled } from '@/lib/messages'
import { Form, LangPicker, TellOpener } from '@/components/form'
import { checkCode, leave, newRequest, savePerson, sendCode, withdrawAll } from './actions'

const checkUrl = (base: string, id: string) => { const u = new URL(base); u.searchParams.set('principal_id', id); return u.href }
type T = ReturnType<typeof translator>
const EMAIL: Record<string, string> = { en: 'Your email', hi: 'आपका ईमेल' }
const NO_CODE: Record<string, [string, string]> = { en: ['No email after a minute? Look in the spam folder too.', 'Send a new code'], hi: ['एक मिनट बाद भी ईमेल नहीं आया? स्पैम फ़ोल्डर भी देखें।', 'नया कोड भेजें'] }
const day = (d: Date | string, lang: string) => new Date(d).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' })

function Purpose({ p, lang, t, choose, on, child }: { p: NoticePurpose; lang: string; t: T; choose?: boolean; on?: boolean; child?: boolean }) {
  const x = p.translations[lang] ?? p
  const body = <span><b>{x.name}</b><p>{x.description}</p>
    <p><small><b>{t('what')}:</b> {x.data_items.join(', ')}<br /><b>{t('retention')}:</b> {p.retention_days} {t('days')}<br /><b>{t('shared')}:</b> {p.recipients.map(r => `${r.name} (${r.service}${r.country !== 'India' ? `, ${r.country}` : ''})`).join(', ') || t('nobody')}{p.legitimate_use_clause && <><br /><b>{t('clause')}</b> {p.legitimate_use_clause}</>}</small></p>
    {choose && child && p.tracking_or_ads && <span className="tag warn">{t('noTracking')}</span>}</span>
  return choose && !(child && p.tracking_or_ads) ? <label className="purpose check"><input type="checkbox" name={`p_${p.code}`} defaultChecked={on} />{body}</label> : <div className="purpose">{body}</div>
}

export default async function Portal({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const org = await portalOrg((await params).slug), q = await searchParams, v = await visitor(org)
  const notice = await withOrg(org.id, tx => latestNotice(tx, org.id))
  if (!notice) return <main className="wrap narrow"><div className="card"><h1>{org.name}</h1><p>This organisation has not published its privacy notice yet.</p></div></main>
  const c = notice.content as NoticeContent, lang = c.languages.includes(q.lang ?? '') ? q.lang! : 'en', t = translator(lang, c.strings[lang])
  const consentItems = c.purposes.filter(p => p.legal_basis === 'consent'), other = c.purposes.filter(p => p.legal_basis !== 'consent')
  const data = v && await withOrg(org.id, async tx => {
    const people = await peopleOf(tx, org.id, v), sel = q.for === 'new' ? undefined : people.find(p => p.id === q.for) ?? people[0]
    return { people: people.map(p => reveal(org.id, p)), sel, consents: sel ? await currentConsents(tx, org.id, sel.id) : [],
      requests: sel ? await tx.rows('SELECT * FROM requests WHERE org_id = $1 AND principal_id = $2 ORDER BY created_at DESC LIMIT 20', [org.id, sel.id]) : [] }
  })
  let to: string | null = null
  try { to = q.to ? decrypt(q.to, org.id) : null } catch { /* a changed link is ignored */ }
  const sel = data?.sel, state = new Map((data?.consents ?? []).map(x => [x.purpose_code, x as Row])), child = sel?.category === 'child'
  const stale = data?.consents.some(x => x.action === 'granted' && x.notice_version_id !== notice.id)
  const hidden = { slug: org.slug, lang }
  const receipt = q.receipt && /^[0-9a-f-]{36}$/.test(q.receipt) && data?.consents.some(x => x.receipt_id === q.receipt) ? q.receipt : null
  const hasSelf = data?.people.some(p => p.contact_hash === v!.hash)

  const Text = <><p>{c.intro[lang]}</p></>
  const Rest = <>
    {other.length > 0 && <><h2>{t('noConsent')}</h2>{other.map(p => <Purpose key={p.code} p={p} lang={lang} t={t} />)}</>}
    <p>{t('withdrawHow')}</p><p>{t('rightsHow')}</p><p>{t('boardHow')} <a href={c.business.board_complaint_url} target="_blank" rel="noreferrer">{c.business.board_complaint_url}</a></p>
    <p>{t('contactHow')} {c.business.contact_name}{c.business.contact_is_dpo && ` (${t('dpo')})`}, <a href={`mailto:${c.business.contact_email}`}>{c.business.contact_email}</a> {c.business.contact_phone}</p>
    <small>{c.business.legal_name}, {c.business.address}</small>
  </>

  return <main className="wrap" style={{ maxWidth: 760 }} lang={lang} dir={isRtl(lang) ? 'rtl' : 'ltr'}>
    <TellOpener origins={org.allowed_origins} receipt={receipt} />
    <div className="row between" style={{ marginBottom: 18 }}><div><h1>{c.business.name}</h1><span className="muted">{t('title')} · {t('version')} <span className="tag good">{notice.version}</span></span></div>
      <LangPicker label={t('language')} value={lang} options={c.languages.map(l => [l, LANGUAGES[l]])} /></div>

    {!v && <>
      <div className="card"><h2>{t('notice')}</h2>{Text}<h2>{t('needConsent')}</h2>{consentItems.map(p => <Purpose key={p.code} p={p} lang={lang} t={t} />)}{Rest}</div>
      <div className="card" id="code"><h2>{t('start')}</h2>
        {to ? <><p>{t('codeSent')} <b>{mask(to)}</b></p><Form action={checkCode} submit={t('verify')} hidden={{ ...hidden, to: q.to! }}><label>{t('code')}<input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={10} /></label></Form><p style={{ marginTop: 14 }}><small>{(NO_CODE[lang] ?? NO_CODE.en)[0]}</small> <a href={`?lang=${lang}#code`}>{(NO_CODE[lang] ?? NO_CODE.en)[1]}</a></p></>
          : <Form action={sendCode} submit={t('sendCode')} hidden={hidden}><label>{smsEnabled() ? t('contact') : EMAIL[lang] ?? t('contact')}<input name="contact" type={smsEnabled() ? 'text' : 'email'} autoComplete={smsEnabled() ? 'on' : 'email'} required maxLength={254} /></label></Form>}</div>
    </>}

    {v && data && <>
      <div className="row between" style={{ marginBottom: 14 }}><span>{mask(v.contact.value)}</span><Form action={leave} submit={t('signOut')} tone="plain" hidden={hidden} /></div>
      {data.people.length > 0 && <div className="card"><h2>{t('people')}</h2><div className="row">{data.people.map(p => <a key={p.id} className={`btn ${p.id === sel?.id ? '' : 'plain'}`} href={`?lang=${lang}&for=${p.id}`}>{p.name}</a>)}<a className={`btn ${sel ? 'plain' : ''}`} href={`?lang=${lang}&for=new`}>+ {t('addPerson')}</a></div></div>}
      <div id="done" aria-live="polite">{receipt && <p className="msg good">{t('saved')} <a href={`/p/${org.slug}/receipt/${receipt}?lang=${lang}`}>{t('receipt')}</a></p>}
        {sel?.guardian_status === 'pending' && <p className="msg warn">{t('guardianPending')} {org.guardian_check_url && <a className="btn" target="_blank" rel="noreferrer" href={checkUrl(org.guardian_check_url, sel.id)}>{t('verifyNow')}</a>}</p>}{stale && <p className="msg warn">{t('updated')}</p>}</div>
      <div className="card"><h2>{t('notice')}</h2>{Text}
        <Form key={sel?.id ?? 'new'} action={savePerson} submit={t('save')} hidden={{ ...hidden, notice: notice.id, ...(sel ? { person: sel.id } : {}) }}>
          {!sel && <><label>{t('name')}<input name="name" autoComplete="name" required maxLength={120} /></label>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="who"><legend><b>{t('who')}</b></legend>
              {!hasSelf && <label className="check"><input type="radio" name="who" value="adult" required />{t('adult')}</label>}
              {org.allow_children && <label className="check"><input type="radio" name="who" value="child" required />{t('child')}</label>}
              <label className="check"><input type="radio" name="who" value="disability" required />{t('disability')}</label></fieldset>
            {org.age_check && <label>{t('birth')}<small>{t('birthWhy')}</small><input name="birth" type="date" required /></label>}
            <div className="guardian"><label>{t('personName')}<input name="person_name" maxLength={120} /></label><label>{t('relationship')}<input name="relationship" maxLength={60} /></label><label className="check"><input type="checkbox" name="declare" />{t('guardianDeclare')}</label></div></>}
          <h2>{t('needConsent')}</h2><p className="muted">{t('optional')}</p>
          {consentItems.map(p => <Purpose key={p.code + (state.get(p.code)?.id ?? '')} p={p} lang={lang} t={t} choose child={child} on={state.get(p.code)?.action === 'granted'} />)}
        </Form>
        {data.consents.some(x => x.action === 'granted') && <div style={{ marginTop: 12 }}><Form action={withdrawAll} submit={t('withdrawAll')} tone="danger" hidden={{ ...hidden, person: sel!.id }} /></div>}
        <hr />{Rest}</div>
      {sel && <>
        <div className="card"><h2>{t('myChoices')}</h2><div className="scroll"><table><tbody>{data.consents.map(x => { const p = c.purposes.find(y => y.code === x.purpose_code); return <tr key={x.id}><td>{p?.translations[lang]?.name ?? p?.name ?? x.purpose_code}</td><td><span className={`tag ${x.action === 'granted' ? 'good' : ''}`}>{t(x.action as 'granted')}</span></td><td>{day(x.created_at, lang)}</td><td><a href={`/p/${org.slug}/receipt/${x.receipt_id}?lang=${lang}`}>{t('receipt')}</a></td></tr> })}</tbody></table></div>
          <a className="btn plain" style={{ marginTop: 12 }} href={`/p/${org.slug}/data?for=${sel.id}`}>{t('myData')}</a></div>
        <div className="card"><h2>{t('newRequest')}</h2>
          {(['access', 'correction', 'erasure', 'grievance'] as const).map(k => <details key={k}><summary>{t(k)}</summary><Form action={newRequest} submit={t('submit')} clear tone={k === 'erasure' ? 'danger' : undefined} hidden={{ ...hidden, person: sel.id, kind: k }}><label>{t('details')}<textarea name="details" maxLength={4000} required={k === 'correction' || k === 'grievance'} /></label></Form></details>)}
          <details><summary>{t('nomination')}</summary><Form action={newRequest} submit={t('submit')} clear hidden={{ ...hidden, person: sel.id, kind: 'nomination' }}><label>{t('nomineeName')}<input name="nominee_name" required maxLength={120} /></label><label>{t('nomineeContact')}<input name="nominee_contact" required /></label><label>{t('relationship')}<input name="nominee_relationship" maxLength={60} /></label></Form></details></div>
        {data.requests.length > 0 && <div className="card"><h2>{t('requests')}</h2>{data.requests.map(r => <div className="purpose" key={r.id}><b>{r.ref}</b> {t(r.kind as 'access')} <span className="tag">{r.status.replace('_', ' ')}</span><p><small>{t('answerBy')}: {day(r.due_at, lang)}</small></p>{r.response_enc && <p><b>{t('answer')}:</b> {open(r.response_enc, org.id)}</p>}</div>)}</div>}
      </>}
    </>}
  </main>
}
