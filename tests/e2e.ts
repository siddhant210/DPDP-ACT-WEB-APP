// Runs the built app against a fresh database and walks through it in a real browser. First: npm run build
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import setup from './setup'
import { totpAt } from '../src/lib/crypto'

const { chromium } = createRequire(import.meta.url)('playwright')
const PORT = 3111, URL_ = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS ?? '/tmp/dpdp-shots'
mkdirSync(SHOTS, { recursive: true })
const stop = await setup()
const env = { ...process.env, APP_URL: URL_, ALLOW_INSECURE_LOCAL: 'true', PLATFORM_ADMIN_EMAILS: 'asha@clinic.example', TRUSTED_PROXY_HOPS: '0' }
delete (env as Record<string, unknown>).DATABASE_OWNER_URL
const mail: { to: string; subject: string; text: string }[] = []
const watch = (p: ReturnType<typeof spawn>) => { let buf = ''; p.stdout!.on('data', d => { buf += d; const lines = buf.split('\n'); buf = lines.pop()!; for (const l of lines) l.startsWith('[message] ') ? mail.push(JSON.parse(l.slice(10))) : /error|failed/i.test(l) && console.log('server:', l) }); p.stderr!.on('data', d => console.log('server:', String(d).trim())) }
const server = spawn('node_modules/.bin/next', ['start', '-p', String(PORT)], { env, detached: true }); watch(server)
const worker = () => new Promise<void>(r => { const w = spawn('node_modules/.bin/tsx', ['--conditions=react-server', 'scripts/worker.ts', '--once'], { env }); watch(w); w.on('exit', () => r()) })
const browser = await chromium.launch({ args: ['--test-third-party-cookie-phaseout'] }) // like browsers that block third-party cookies
const problems: string[] = []
const wait = async <T>(f: () => T | undefined | false): Promise<T> => { for (let i = 0; i < 100; i++) { const v = f(); if (v) return v; await new Promise(r => setTimeout(r, 100)) } throw new Error('timed out') }
const step = (s: string) => console.log('✓', s)
async function newPage(phone = false) {
  const p = await (await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 850 }, timezoneId: 'Asia/Kolkata' })).newPage()
  p.setDefaultTimeout(10_000)
  p.on('console', (m: any) => m.type() === 'error' && !/status of 4/.test(m.text()) && problems.push(m.text())); p.on('pageerror', (e: Error) => problems.push(e.message)); p.on('dialog', (d: any) => d.accept())
  return p
}
const noOverflow = async (p: any, name: string) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? '' : [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map(e => e.outerHTML.slice(0, 120)).join('\n') || 'something'), '', `${name} scrolls sideways`)
const secrets: Record<string, string> = {}, saved: Record<string, string[]> = {}
const PASS = 'a long test password'

async function business(name: string, email: string, industry: string) {
  const p = await newPage()
  await p.goto(URL_ + '/signup')
  await p.fill('[name=name]', 'Asha Rao'); await p.fill('[name=email]', email); await p.fill('[name=password]', PASS)
  await p.fill('[name=business]', name); await p.fill('[name=legal_name]', name + ' Pvt Ltd'); await p.fill('[name=title]', 'Director'); await p.selectOption('[name=industry]', industry); await p.check('[name=agree]')
  await p.click('text=Create account')
  const m = await wait(() => mail.find(x => x.to === email && /Confirm/.test(x.subject)))
  await p.goto(m.text.match(/http\S+/)![0]); await p.click('button:text("Confirm")'); await p.waitForURL('**/login')
  await p.fill('[name=email]', email); await p.fill('[name=password]', PASS); await p.click('button:text("Log in")')
  await p.waitForURL('**/account') // cannot reach data before two-step login is on
  await p.click('text=Set up two-step login')
  secrets[email] = await p.textContent('code')
  await p.fill('[name=code]', totpAt(secrets[email], Math.floor(Date.now() / 30000)))
  await p.click('button:text("Turn on")'); await p.waitForSelector('text=Save your recovery codes'); saved[email] = await p.locator('.codes code').allTextContents(); await p.click('text=I have saved them'); await p.waitForURL('**/app')
  await p.goto(URL_ + '/app/settings')
  await p.fill('[name=address]', '12 MG Road, Pune'); await p.fill('[name=contact_phone]', '020 5550 1234'); await p.fill('[name=board_complaint_url]', 'https://board.example'); await p.click('text=Save settings'); await p.waitForSelector('text=Saved.')
  await p.goto(URL_ + '/app/notice'); await p.click('text=Publish new version'); await p.waitForSelector('text=is live')
  await p.goto(URL_ + '/app')
  return { p, portal: (await p.textContent('main a[href*="/p/"]')) as string }
}
async function enter(portal: string, contact: string, phone = true) {
  const p = await newPage(phone)
  await p.goto(portal); const seen = mail.length
  await p.fill('[name=contact]', contact); await p.locator('#code button').click(); await p.waitForSelector('[name=code]')
  const code = (await wait(() => mail.slice(seen).find(x => /is your code/.test(x.text)))).text.slice(0, 6)
  await p.fill('[name=code]', code === '000000' ? '000001' : '000000'); await p.locator('#code button').click(); await p.waitForSelector('.msg.bad')
  await p.fill('[name=code]', code); await p.locator('#code button').click(); await p.waitForSelector('button:has-text("Save my choices")')
  return p
}
try {
  for (let i = 0; ; i++) { try { if ((await fetch(URL_ + '/api/health')).ok) break } catch {} if (i > 100) throw new Error('server did not start'); await new Promise(r => setTimeout(r, 100)) }
  const { p: staff, portal } = await business('Asha Clinic', 'asha@clinic.example', 'healthcare')
  step('sign-up, email check, two-step login, settings and notice')

  await staff.goto(URL_ + '/app/vendors'); await staff.fill('[name=name]', 'LabCo'); await staff.fill('[name=service]', 'Blood tests'); await staff.click('text=Add vendor'); await staff.waitForSelector('text=Saved.')
  await staff.goto(URL_ + '/app/purposes')
  const labs = staff.locator('.card', { hasText: 'share_labs' }); await labs.locator('summary').click(); await labs.locator('[name=vendors]').check(); await labs.locator('button:text("Save")').click(); await labs.locator('text=Saved.').waitFor()
  await staff.goto(URL_ + '/app/notice'); await staff.click('text=Publish new version'); await staff.waitForSelector('text=is live')

  const c = await enter(portal, '98765 43210')
  assert.equal(await c.locator('input[type=checkbox]:checked').count(), 0, 'nothing may be ticked in advance')
  await c.screenshot({ path: SHOTS + '/portal-phone.png', fullPage: true }); await noOverflow(c, 'portal')
  await c.fill('[name=name]', 'Ravi Kumar'); await c.check('[name=who][value=adult]'); await c.fill('[name=birth]', '1990-05-01'); await c.check('[name=p_treatment]'); await c.check('[name=p_share_labs]')
  await c.click('text=Save my choices'); await c.waitForSelector('text=Your receipt is ready')
  await c.click('#done a'); await c.waitForSelector('text=Consent receipt'); await c.goBack()
  step('customer signs in with a code and gives consent; wrong code refused')

  await staff.goto(URL_ + '/app/developers'); await staff.fill('[name=name]', 'Server'); await staff.click('text=Create key')
  const key = await staff.textContent('.msg.warn code')
  const api = async (path: string, body: object, k = key) => { const r = await fetch(URL_ + '/api/v1/consents' + path, { method: 'POST', headers: { authorization: `Bearer ${k}` }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() } }
  const who = { contact: '+919876543210' }
  assert.equal((await api('/check', { ...who, purpose: 'treatment' })).allowed, true)
  assert.equal((await api('/check', { ...who, purpose: 'marketing' })).reason, 'consent_declined')
  assert.equal((await api('/check', { ...who, purpose: 'treatment' }, 'ck_wrong_wrong_wrong_wrong')).status, 401)
  const made = await api('', { contact: 'new@example.com', name: 'New', adult: true, notice_version: `${new Date().getUTCFullYear()}.2`, choices: { treatment: true } })
  assert.ok(made.receipt_id, JSON.stringify(made))
  assert.equal((await api('', { contact: 'new@example.com', notice_version: 'old', choices: { treatment: true } })).status, 409)
  step('API answers correctly')

  await c.goto(portal + '?lang=hi'); await c.waitForSelector('text=चिकित्सा देखभाल'); await c.screenshot({ path: SHOTS + '/portal-hindi.png' })
  await c.click('text=सभी सहमति वापस लें'); await c.waitForSelector('text=सहेजा गया')
  assert.equal((await api('/check', { ...who, purpose: 'treatment' })).reason, 'consent_withdrawn')
  await staff.goto(URL_ + '/app/vendors'); await staff.waitForSelector('text=stop using'); await staff.click('text=Vendor confirmed all'); await staff.waitForSelector('text=stop using', { state: 'detached' })
  step('withdrawal in Hindi reaches the API and the vendor list')

  await c.goto(portal); await c.click('summary:text("Raise a grievance")')
  const g = c.locator('details[open]'); await g.locator('textarea').fill('You keep sending me messages'); await g.locator('button').click(); await c.waitForSelector('text=✓ GRV-')
  await staff.goto(URL_ + '/app/requests'); await staff.click('text=/GRV-/'); await staff.waitForSelector('text=You keep sending me messages')
  await staff.fill('[name=response]', 'We have stopped all messages to you. Sorry.'); await staff.click('text=Send answer and close'); await staff.waitForSelector('text=Answer sent')
  await worker(); assert.ok(mail.some(m => m.to === '+919876543210' && /stopped all messages/.test(m.text)))
  step('grievance answered and delivered')

  // A vendor who is told by email and confirms with the link.
  await staff.goto(URL_ + '/app/vendors'); await staff.click('summary:text("Edit")'); await staff.locator('details[open] [name=contact_email]').fill('privacy@labco.example'); await staff.locator('details[open] [name=notify]').selectOption('email'); await staff.locator('details[open] button:text("Save")').click(); await staff.waitForSelector('text=Saved.')
  const ver = `${new Date().getUTCFullYear()}.2`
  assert.ok((await api('', { ...who, notice_version: ver, choices: { share_labs: true } })).receipt_id); assert.ok((await api('/withdraw', { ...who, purposes: ['share_labs'] })).receipt_id)
  await worker()
  const told = await wait(() => mail.find(m => m.to === 'privacy@labco.example')); assert.ok(!/Ravi/.test(told.text))
  const lab = await newPage(true); await lab.goto(told.text.match(/http\S+/)![0]); await lab.waitForSelector('text=Ravi Kumar'); await lab.screenshot({ path: SHOTS + '/vendor-link.png', fullPage: true }); await noOverflow(lab, 'vendor link')
  await lab.click('text=Yes, all of these are done'); await lab.waitForSelector('text=Nothing is waiting'); assert.equal(await lab.locator('text=Ravi Kumar').count(), 0)
  await lab.goto(lab.url().slice(0, -1) + (lab.url().endsWith('0') ? '1' : '0')); await lab.waitForSelector('text=This link does not work')
  await staff.reload(); assert.equal(await staff.locator('text=Waiting for vendors').count(), 0)
  step('vendor confirms from a private email link')

  const teen = await enter(portal, 'teen@example.com')
  await teen.fill('[name=name]', 'Teen'); await teen.check('[name=who][value=adult]'); await teen.fill('[name=birth]', `${new Date().getFullYear() - 15}-01-01`); await teen.click('text=Save my choices'); await teen.waitForSelector('text=You are under 18')
  await teen.fill('[name=birth]', '1990-01-01'); await teen.click('text=Save my choices'); await teen.waitForSelector('text=A parent or guardian must do this')
  step('someone under 18 is stopped, and cannot retry with another date')

  await staff.goto(URL_ + '/app/data'); await staff.click('button:text("Add the usual places")'); await staff.waitForSelector('text=Patient records software')
  const add = staff.locator('.card', { hasText: 'Add a place' }); await add.locator('[name=name]').fill('Reception register'); await add.locator('summary').click(); await add.locator('details textarea').fill('patient_name,mobile,religion'); await add.locator('text=Add these').click()
  assert.equal(await add.locator('[name=data_items]').inputValue(), 'Name, Mobile number, Religion or caste')
  await add.locator('[name=purposes]').first().check(); await add.locator('button:text("Add place")').click(); await staff.waitForSelector('text=/Reception register.*holds.*Religion or caste/')
  await staff.screenshot({ path: SHOTS + '/datamap.png', fullPage: true })
  step('data map: usual places, headings check and gaps')

  await staff.goto(URL_ + '/app/notice/ta')
  for (const x of await staff.locator('main form input:not([type=hidden]):not([type=checkbox]), main form textarea').all()) if (!await x.inputValue()) await x.fill('தமிழ்')
  await staff.click('text=Save draft'); await staff.waitForSelector('text=Saved as a draft'); await staff.goto(URL_ + '/app/notice'); assert.equal(await staff.locator('p:has-text("Languages in the next version") >> text=தமிழ்').count(), 0)
  await staff.goto(URL_ + '/app/notice/ta'); await staff.check('[name=reviewed]'); await staff.click('text=Save draft'); await staff.waitForSelector('text=Saved as a draft')
  await staff.goto(URL_ + '/app/notice'); await staff.click('text=Publish new version'); await staff.waitForSelector('text=is live')
  const tam = await newPage(true); await tam.goto(portal + '?lang=ta'); await tam.waitForSelector('text=உங்கள் தரவு, உங்கள் தேர்வு'); await tam.screenshot({ path: SHOTS + '/portal-tamil.png' }); await noOverflow(tam, 'tamil')
  step('Tamil opens only after a fluent speaker confirms it')

  const mum = await enter(portal, 'mum@example.com')
  await mum.fill('[name=name]', 'Meera'); await mum.check('[name=who][value=child]'); await mum.fill('[name=person_name]', 'Little Tara'); await mum.fill('[name=relationship]', 'Mother'); await mum.check('[name=declare]'); await mum.fill('[name=birth]', '1990-01-01')
  await mum.click('text=Save my choices'); await mum.waitForSelector('text=18 or older'); await mum.fill('[name=birth]', `${new Date().getFullYear() - 8}-01-01`)
  await mum.check('[name=p_treatment]'); await mum.click('text=Save my choices'); await mum.waitForSelector('text=We must check that you are the parent')
  assert.equal(await mum.locator('[name=p_marketing]').count(), 0)
  await staff.goto(URL_ + '/app/people?show=guardians'); await staff.click('text=Little Tara'); await staff.waitForSelector('text=Check the guardian')
  const kid = { principal_id: staff.url().split('/').pop() }
  assert.equal((await api('/check', { ...kid, purpose: 'treatment' })).reason, 'guardian_not_verified')
  await staff.click('text=Save result'); await staff.waitForSelector('text=Check the guardian', { state: 'detached' })
  assert.equal((await api('/check', { ...kid, purpose: 'treatment' })).allowed, true)
  assert.equal((await api('/check', { ...kid, purpose: 'marketing' })).reason, 'not_allowed_for_children')
  step('child: blocked until the guardian is checked; marketing always blocked')

  await staff.goto(URL_ + '/app/breaches'); await staff.fill('[name=title]', 'Lost laptop'); await staff.fill('[name=nature]', 'A laptop was stolen'); await staff.fill('[name=aware_at]', new Date(Date.now() - 3600_000 + 5.5 * 3600_000).toISOString().slice(0, 16)); await staff.click('text=Record breach'); await staff.waitForURL('**/breaches/*')
  await staff.click('text=Send to affected people'); await staff.waitForSelector('text=First fill in')
  for (const [k, v] of [['extent', '3 people'], ['impact', 'Contact by strangers'], ['mitigation', 'Laptop wiped'], ['safety_steps', 'Ignore unknown calls']]) await staff.fill(`[name=${k}]`, v)
  await staff.click('button:text-is("Save")'); await staff.waitForSelector('text=Saved.'); await staff.click('text=Send to affected people'); await staff.waitForSelector('text=3 people,')
  await staff.screenshot({ path: SHOTS + '/breach.png' })
  await worker(); assert.equal(mail.filter(m => /personal data breach at/.test(m.subject)).length, 3)
  step('breach recorded and affected people told')

  const { p: rival, portal: portal2 } = await business('Rival Shop', 'bob@rival.example', 'ecommerce')
  await rival.goto(staff.url()); assert.ok(!/Lost laptop/.test(await rival.content()))
  await rival.goto(`${URL_}/app/people/${kid.principal_id}`); assert.ok(!/Tara/.test(await rival.content()))
  await staff.goto(URL_ + '/platform'); const mine = staff.locator('.card', { hasText: 'Asha Clinic Pvt Ltd' }); await mine.locator('text=Agreements signed').waitFor()
  await mine.locator('summary:text("Signed agreements")').click(); assert.equal(await mine.locator('a[href*="/platform/agreement/"]').count(), 2); await staff.screenshot({ path: SHOTS + '/signed.png' })
  await mine.locator('a:text("Data Processing Agreement")').click(); await staff.waitForSelector('text=Text matches'); const signedUrl = staff.url(); await staff.screenshot({ path: SHOTS + '/agreement.png' })
  await staff.setViewportSize({ width: 390, height: 844 }); await noOverflow(staff, 'signed agreement'); await staff.screenshot({ path: SHOTS + '/agreement-phone.png' }); await staff.setViewportSize({ width: 1200, height: 850 })
  await rival.goto(signedUrl); await rival.waitForURL('**/account')
  await rival.goto(URL_ + '/platform'); await rival.waitForURL('**/account')
  await c.goto(portal2); await c.waitForSelector('[name=contact]') // a session at one business is not valid at another
  assert.equal((await fetch(URL_ + '/app/export/consents')).status, 403)
  assert.equal((await staff.goto(URL_ + '/app/billing')).status(), 404); await staff.goto(URL_ + '/app'); assert.equal(await staff.locator('a[href="/app/billing"]').count(), 0)
  step('businesses cannot see each other')

  // Forgotten password, then a lost phone.
  const LP = 'lost@shop.example', NEWPASS = 'another long password'
  await business('Lost Shop', LP, 'other')
  const l = await newPage(true); await l.goto(URL_ + '/login'); await l.screenshot({ path: SHOTS + '/login-phone.png' }); await noOverflow(l, 'login')
  await l.fill('[name=password]', 'typed'); await l.click('[aria-label="Show password"]'); assert.equal(await l.getAttribute('[name=password]', 'type'), 'text'); await l.click('[aria-label="Hide password"]'); assert.equal(await l.getAttribute('[name=password]', 'type'), 'password')
  await l.click('text=Forgot password?'); await l.waitForURL('**/forgot'); await l.fill('[name=email]', LP); await l.click('text=Send reset link'); await l.waitForSelector('text=a reset link is on its way')
  const link = (await wait(() => mail.find(x => x.to === LP && /^Reset/.test(x.subject)))).text.match(/http\S+/)![0]
  await l.goto(link); await l.fill('[name=password]', 'short'); await l.waitForSelector('text=7 more characters needed'); await l.fill('[name=password]', NEWPASS); await l.waitForSelector('text=Long enough'); await l.click('text=Save password'); await l.waitForSelector('text=Your password is changed')
  const again = await newPage(); await again.goto(link); await again.waitForSelector('text=This link no longer works')
  const signIn = async (pass: string, code: string, ok: string) => { await l.goto(URL_ + '/login'); await l.fill('[name=email]', LP); await l.fill('[name=password]', pass); await l.click('button:text("Log in")'); if (!code) return void await l.waitForSelector(ok); await l.click('text=Lost your phone?'); await l.fill('[name=code]', code); await l.click('button:text("Log in")'); await l.waitForSelector(ok) }
  await signIn(PASS, '', 'text=Wrong email or password')
  await signIn(NEWPASS, 'AAAAA-AAAAA', 'text=That recovery code is wrong')
  await signIn(NEWPASS, saved[LP][0].toLowerCase(), 'text=Make new recovery codes'); await wait(() => mail.find(x => x.to === LP && /recovery code was used/.test(x.subject)))
  await l.click('summary:text("Move to a new phone")'); const move = l.locator('details[open]'); await move.locator('[name=current]').fill(NEWPASS); await move.locator('[name=code]').fill(saved[LP][0]); await move.locator('button:text("Show the new QR code")').click(); await l.waitForSelector('text=wrong or already used')
  await move.locator('[name=code]').fill(saved[LP][1]); await move.locator('button:text("Show the new QR code")').click(); await l.waitForSelector('text=Scan this with your new phone')
  const fresh = (await l.locator('#two-step code').first().textContent())!; assert.notEqual(fresh, secrets[LP])
  await l.fill('#two-step [name=code]', totpAt(secrets[LP], Math.floor(Date.now() / 30000))); await l.click('text=Use this phone'); await l.waitForSelector('text=That code is wrong')
  await l.fill('#two-step [name=code]', totpAt(fresh, Math.floor(Date.now() / 30000))); await l.click('text=Use this phone'); await l.waitForSelector('text=Save your recovery codes'); await noOverflow(l, 'recovery codes'); await l.click('text=I have saved them'); await l.waitForURL('**/app')
  await l.click('[aria-label="Open menu"]'); await l.locator('nav.side >> text=Requests').waitFor(); await new Promise(r => setTimeout(r, 300)); await l.screenshot({ path: SHOTS + '/menu-phone.png' }); await l.locator('nav.side >> text=Vendors').click(); await l.waitForURL('**/app/vendors'); await l.locator('nav.side').waitFor({ state: 'hidden' })
  await signIn(NEWPASS, saved[LP][2], 'text=That recovery code is wrong')
  step('eye button, forgotten password, lost phone, new phone and phone menu')

  // Mobile API. The next time step is used because a code works only once.
  const mob = async (path: string, body?: object, t = '') => { const r = await fetch(URL_ + '/api/mobile/' + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${t}` }, body: body && JSON.stringify(body) }); return { status: r.status, ...await r.json() } }
  assert.equal((await mob('login', { email: 'asha@clinic.example', password: PASS })).need_code, true)
  assert.equal((await mob('login', { email: 'asha@clinic.example', password: 'wrong password' })).status, 401)
  const { token } = await mob('login', { email: 'asha@clinic.example', password: PASS, code: totpAt(secrets['asha@clinic.example'], Math.floor(Date.now() / 30000) + 1) })
  assert.equal((await mob('home', undefined, token)).organisation, 'Asha Clinic')
  assert.equal((await mob('home')).status, 401)
  assert.equal((await mob('requests', undefined, token)).items.length, 1)
  step('mobile API')

  // The website button, on a page from another origin (another port is another origin).
  const shop = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(`<h1>Shop</h1><script src="${URL_}/widget.js" data-org="${portal.split('/').pop()}"></script><script>addEventListener('dpdp:consent',e=>document.title=e.detail.receipt)</script>`) }).listen(3112, '127.0.0.1')
  await staff.goto(URL_ + '/app/developers'); await staff.fill('[name=origins]', 'http://localhost:3112'); await staff.click('text=Save websites'); await staff.waitForSelector('text=Saved.')
  const site = await c.context().newPage(); await site.goto('http://localhost:3112')
  const [pop] = await Promise.all([site.waitForEvent('popup'), site.click('text=Privacy choices')])
  await pop.check('[name=p_reminders]'); await pop.click('text=Save my choices'); await site.waitForFunction(() => /^[0-9a-f-]{36}$/.test(document.title))
  step('website button reports the saved choice')

  // The whole form inside another website. First from a website that was not approved.
  const inline = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(`<h1>Shop</h1><script src="${URL_}/widget.js" data-org="${portal.split('/').pop()}" data-mode="inline"></script><script>addEventListener('dpdp:consent',e=>document.title=e.detail.receipt)</script>`) }).listen(3113, '127.0.0.1')
  const spare = problems.length, visitor = await newPage(true)
  await visitor.goto('http://evil.localhost:3113'); await new Promise(r => setTimeout(r, 1500)); assert.equal(await visitor.frameLocator('iframe').locator('[name=contact]').count(), 0, 'must not be framed'); problems.length = spare
  await staff.goto(URL_ + '/app/developers'); await staff.fill('[name=origins]', 'http://localhost:3112\nhttp://shop.localhost:3113'); await staff.click('text=Save websites'); await staff.waitForSelector('text=Saved.')
  const until = Date.now() + 31_000 // the list of approved websites is remembered for 30 seconds, so look at every page meanwhile
  for (const [path, name] of [['/', 'home'], ['/signup', 'signup'], ['/account', 'account'], ['/app/settings', 'settings'], ['/app/requests', 'requests'], ['/app/breaches', 'breaches'], ['/app/developers', 'developers'], ['/app', 'overview'], ['/app/purposes', 'purposes'], ['/app/people', 'people'], ['/app/assessments', 'assessments'], ['/app/team', 'team'], ['/app/agreements', 'agreements'], ['/app/notice', 'notice'], ['/app/notice/ta', 'tamil'], ['/platform', 'platform'], ['/legal/dpa', 'dpa']]) {
    const r = await staff.goto(URL_ + path); assert.equal(r.status(), 200, path); assert.equal(await staff.locator('text=This page could not be opened').count(), 0, path)
    await staff.screenshot({ path: `${SHOTS}/${name}.png` }); await noOverflow(staff, path)
    await staff.setViewportSize({ width: 390, height: 844 }); await new Promise(r => setTimeout(r, 250)); await noOverflow(staff, path + ' (phone)'); await staff.screenshot({ path: `${SHOTS}/${name}-phone.png` }); await staff.setViewportSize({ width: 1200, height: 850 })
  }
  await new Promise(r => setTimeout(r, Math.max(0, until - Date.now())))
  await visitor.goto('http://shop.localhost:3113'); const f = visitor.frameLocator('iframe'), from = mail.length
  await f.locator('[name=contact]').fill('inline@example.com'); await f.locator('#code button').click(); await f.locator('[name=code]').waitFor()
  await f.locator('[name=code]').fill((await wait(() => mail.slice(from).find(x => /is your code/.test(x.text)))).text.slice(0, 6)); await f.locator('#code button').click()
  await f.locator('[name=name]').fill('Inline Person'); await f.locator('[name=who][value=adult]').check(); await f.locator('[name=birth]').fill('1985-01-01'); await f.locator('[name=p_treatment]').check(); await f.locator('text=Save my choices').click()
  await visitor.waitForFunction(() => /^[0-9a-f-]{36}$/.test(document.title)); assert.ok(await visitor.evaluate(() => document.querySelector('iframe')!.offsetHeight > 1000), 'the frame grows'); await noOverflow(visitor, 'inline form')
  await visitor.screenshot({ path: SHOTS + '/inline.png' })
  for (const x of [shop, inline]) { x.close(); x.closeAllConnections() }
  step('whole form works inside an approved website, and only there')

  await staff.goto(URL_ + '/app/audit'); await staff.waitForSelector('text=Every entry is linked and unchanged')
  assert.deepEqual(problems, [])
  step('every page opens on desktop and phone without browser errors')
  console.log('ALL PASSED')
} catch (e) { console.error(e); for (const [i, x] of browser.contexts().entries()) await x.pages()[0]?.screenshot({ path: `${SHOTS}/fail-${i}.png` }); console.log(problems); process.exitCode = 1 } finally { await browser.close(); process.kill(-server.pid!); await stop() }
