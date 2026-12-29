import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { ApiError, call, remember, restore, SITE, type Breach, type Detail, type Home, type Item } from './api'

type Screen = { name: 'home' } | { name: 'requests' } | { name: 'request'; id: string } | { name: 'breaches' } | { name: 'account' }
const KIND: Record<string, string> = { access: 'See data', correction: 'Correct data', erasure: 'Erase data', nomination: 'Nomination', grievance: 'Grievance' }
const say = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong.'
function left(at: string) { const h = (new Date(at).getTime() - Date.now()) / 3600_000, a = Math.abs(h), t = a < 72 ? `${Math.ceil(a)} hours` : `${Math.floor(a / 24)} days`; return h < 0 ? `Late by ${t}` : `${t} left` }

const Btn = ({ title, onPress, tone, busy }: { title: string; onPress: () => void; tone?: 'plain' | 'danger'; busy?: boolean }) =>
  <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={({ pressed }) => [s.btn, tone && s.plain, (pressed || busy) && { opacity: 0.6 }]}><Text style={[s.btnText, tone && { color: tone === 'danger' ? RED : INK }]}>{busy ? 'Please wait…' : title}</Text></Pressable>
const Field = ({ label, ...p }: { label: string } & TextInputProps) => <View style={{ marginBottom: 14 }}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} {...p} style={[s.input, p.multiline && { minHeight: 110, textAlignVertical: 'top' }]} /></View>
const Card = ({ children }: { children: React.ReactNode }) => <View style={s.card}>{children}</View>
const Tag = ({ text, bad }: { text: string; bad?: boolean }) => <Text style={[s.tag, bad && { backgroundColor: '#fcecec', color: RED }]}>{text}</Text>

function useLoad<T>(path: string, onLogout: () => void) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(true)
  const load = useCallback(async () => {
    setBusy(true); setError('')
    try { setData(await call<T>(path)) } catch (e) { if (e instanceof ApiError && e.status === 401) onLogout(); else setError(say(e)) } finally { setBusy(false) }
  }, [path, onLogout])
  useEffect(() => { void load() }, [load])
  return { data, error, busy, load }
}
function Page({ title, back, state, children }: { title: string; back?: () => void; state?: { error: string; busy: boolean; data: unknown; load: () => void }; children: React.ReactNode }) {
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page} refreshControl={state ? <RefreshControl refreshing={state.busy && !!state.data} onRefresh={state.load} /> : undefined}>
    {back && <Pressable accessibilityRole="button" onPress={back} style={s.back}><Text style={s.link}>‹ Back</Text></Pressable>}<Text accessibilityRole="header" style={s.h1}>{title}</Text>
    {state?.error ? <Card><Text style={s.bad}>{state.error}</Text><Btn title="Try again" onPress={state.load} /></Card> : null}{state && !state.data && state.busy ? <ActivityIndicator size="large" color={BRAND} /> : children}
  </ScrollView>
}

function Login({ done }: { done: () => void }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState(''), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const go = async () => {
    setBusy(true); setError('')
    try { const r = await call<{ token?: string; need_code?: boolean }>('login', { email, password, code }); if (r.token) { await remember(r.token); done() } else setAsk(true) } catch (e) { setError(say(e)) } finally { setBusy(false) }
  }
  return <Page title="Log in"><Card>
    <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" /><Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" autoCapitalize="none" />
    {ask && <Field label="6-digit code from your authenticator app, or a recovery code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} autoComplete="one-time-code" maxLength={20} autoFocus />}
    {error ? <Text accessibilityLiveRegion="polite" style={s.bad}>{error}</Text> : null}<Btn title="Log in" busy={busy} onPress={go} /></Card>
    <Text style={s.muted}>For teams that already use this service at work. Set up your account on the website first.</Text></Page>
}
function HomeScreen({ go, out }: { go: (x: Screen) => void; out: () => void }) {
  const st = useLoad<Home>('home', out), h = st.data
  const rows: [string, number, Screen, boolean][] = h ? [['Open requests', h.counts.open_requests, { name: 'requests' }, false], ['Late requests', h.counts.late_requests, { name: 'requests' }, true], ['Open breaches', h.counts.open_breaches, { name: 'breaches' }, true]] : []
  return <Page title={h?.organisation ?? 'Overview'} state={st}>{h && <>
    {rows.map(([n, v, to, bad]) => <Pressable key={n} accessibilityRole="button" onPress={() => go(to)} style={s.card}><Text style={[s.big, bad && v > 0 && { color: RED }]}>{v}</Text><Text style={s.text}>{n}</Text></Pressable>)}
    <Card><Text style={s.text}>{h.counts.people.toLocaleString('en-IN')} people in your records</Text>{h.counts.guardian_checks > 0 && <Text style={s.text}>{h.counts.guardian_checks} guardian checks are waiting on the website</Text>}<Btn title="Share your consent page" onPress={() => void Share.share({ message: `${SITE}/p/${h.slug}` })} /></Card></>}</Page>
}
function Requests({ go, out }: { go: (x: Screen) => void; out: () => void }) {
  const st = useLoad<{ items: Item[] }>('requests', out)
  return <Page title="Requests" state={st}>{st.data?.items.length === 0 && <Text style={s.muted}>No requests yet.</Text>}{st.data?.items.map(r => <Pressable key={r.id} accessibilityRole="button" onPress={() => go({ name: 'request', id: r.id })} style={s.card}><Text style={s.h2}>{KIND[r.kind]}</Text><Text style={s.muted}>{r.ref}</Text><Tag text={r.closed_at ? r.status : left(r.due_at)} bad={!r.closed_at && new Date(r.due_at) < new Date()} /></Pressable>)}</Page>
}
function Request({ id, back, out }: { id: string; back: () => void; out: () => void }) {
  const st = useLoad<Detail>(`requests/${id}`, out), r = st.data, [answer, setAnswer] = useState(''), [busy, setBusy] = useState(false)
  const send = (outcome: 'resolved' | 'rejected') => Alert.alert(outcome === 'resolved' ? 'Resolve this request?' : 'Reject this request?', r?.kind === 'erasure' && outcome === 'resolved' ? 'This erases the person now. It cannot be undone.' : 'Your answer will be sent to the person.', [{ text: 'Cancel', style: 'cancel' }, { text: outcome === 'resolved' ? 'Resolve' : 'Reject', style: 'destructive', onPress: async () => {
    setBusy(true)
    try { await call(`requests/${id}`, { outcome, response: answer }); st.load() } catch (e) { Alert.alert('Not sent', say(e)) } finally { setBusy(false) }
  } }])
  return <Page title={r ? KIND[r.kind] : 'Request'} back={back} state={st}>{r && <><Card><Text style={s.h2}>{r.person}</Text><Text style={s.muted}>{r.ref}</Text><Tag text={r.closed_at ? r.status : left(r.due_at)} /><Text style={[s.text, { marginTop: 10 }]}>{r.details || 'No details written.'}</Text></Card>
    <Card>{r.closed_at ? <><Text style={s.label}>Answer sent</Text><Text style={s.text}>{r.answer ?? 'Erased'}</Text></> : <><Field label="Message to the person" value={answer} onChangeText={setAnswer} multiline maxLength={5000} /><Btn title="Resolve" busy={busy} onPress={() => send('resolved')} /><Btn title="Reject, with reasons" tone="danger" busy={busy} onPress={() => send('rejected')} /></>}</Card></>}</Page>
}
function Breaches({ out }: { out: () => void }) {
  const st = useLoad<{ items: Breach[] }>('breaches', out), [title, setTitle] = useState(''), [nature, setNature] = useState(''), [busy, setBusy] = useState(false)
  const add = async () => { setBusy(true); try { await call('breaches', { title, nature }); setTitle(''); setNature(''); st.load(); Alert.alert('Recorded', 'The 72-hour clock has started. Finish the report on the website.') } catch (e) { Alert.alert('Not saved', say(e)) } finally { setBusy(false) } }
  return <Page title="Breaches" state={st}>{st.data?.items.map(b => <Card key={b.id}><Text style={s.h2}>{b.title}</Text><Text style={s.muted}>{b.ref}</Text><Tag text={b.closed_at ? 'Closed' : b.board_detailed_at ? 'Detailed report recorded' : `Detailed report: ${left(b.due_at)}`} bad={!b.closed_at && !b.board_detailed_at} /><Text style={s.text}>{b.board_initial_at ? '✓ Board told' : '• Tell the Board'}{'\n'}{b.principals_notified_at ? '✓ People told' : '• Tell the people affected'}</Text></Card>)}
    <Card><Text style={s.h2}>Record a breach now</Text><Field label="Short title" value={title} onChangeText={setTitle} maxLength={200} /><Field label="What happened (no names of affected people)" value={nature} onChangeText={setNature} multiline maxLength={4000} /><Btn title="Record and start the clock" busy={busy} onPress={add} /></Card></Page>
}
function Account({ out }: { out: () => void }) {
  const [password, setPassword] = useState(''), [busy, setBusy] = useState(false)
  const remove = () => Alert.alert('Delete your account?', 'Your login is erased for good.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { setBusy(true); try { await call('delete-account', { password }); out() } catch (e) { Alert.alert('Not deleted', say(e)) } finally { setBusy(false) } } }])
  return <Page title="Account"><Card><Btn title="Privacy policy" tone="plain" onPress={() => void Linking.openURL(`${SITE}/legal/privacy`)} /><Btn title="Log out" tone="plain" onPress={async () => { try { await call('logout', {}) } catch { /* the phone still forgets the login */ } out() }} /></Card>
    <Card><Text style={s.h2}>Delete account</Text><Field label="Current password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" /><Btn title="Delete my account" tone="danger" busy={busy} onPress={remove} /></Card></Page>
}

export default function App() {
  const [ready, setReady] = useState(false), [user, setUser] = useState(false), [screen, setScreen] = useState<Screen>({ name: 'home' })
  useEffect(() => { restore().then(setUser).catch(() => setUser(false)).finally(() => setReady(true)) }, [])
  const out = useCallback(() => { void remember(null); setUser(false); setScreen({ name: 'home' }) }, [])
  useEffect(() => { const h = BackHandler.addEventListener('hardwareBackPress', () => { if (!user || screen.name === 'home') return false; setScreen(screen.name === 'request' ? { name: 'requests' } : { name: 'home' }); return true }); return () => h.remove() }, [screen, user])
  const tabs: [Screen['name'], string][] = [['home', 'Home'], ['requests', 'Requests'], ['breaches', 'Breaches'], ['account', 'Account']]
  return <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }}><StatusBar style="dark" /><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    {!ready ? <ActivityIndicator style={{ flex: 1 }} size="large" color={BRAND} /> : !user ? <Login done={() => setUser(true)} /> : <>
      <View style={{ flex: 1 }}>{screen.name === 'home' ? <HomeScreen go={setScreen} out={out} /> : screen.name === 'requests' ? <Requests go={setScreen} out={out} /> : screen.name === 'request' ? <Request id={screen.id} back={() => setScreen({ name: 'requests' })} out={out} /> : screen.name === 'breaches' ? <Breaches out={out} /> : <Account out={out} />}</View>
      <View style={s.tabs} accessibilityRole="tablist">{tabs.map(([n, t]) => { const on = screen.name === n || (n === 'requests' && screen.name === 'request'); return <Pressable key={n} accessibilityRole="tab" accessibilityState={{ selected: on }} style={s.tab} onPress={() => setScreen({ name: n } as Screen)}><Text style={{ fontWeight: on ? '700' : '400', color: on ? BRAND : INK }}>{t}</Text></Pressable> })}</View></>}
  </KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>
}
const INK = '#25122b', BRAND = '#5a1e5c', RED = '#9f2222'
const s = StyleSheet.create({
  page: { padding: 18, paddingBottom: 40 }, h1: { fontSize: 26, fontWeight: '700', color: INK, marginBottom: 14 }, h2: { fontSize: 17, fontWeight: '700', color: INK, marginBottom: 4 }, big: { fontSize: 32, fontWeight: '700', color: INK }, text: { fontSize: 16, lineHeight: 23, color: INK }, muted: { fontSize: 14, color: '#566075', marginBottom: 6 }, bad: { color: RED, fontSize: 15, marginBottom: 10 },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dbe1e8', borderRadius: 12, padding: 16, marginBottom: 12 }, label: { fontSize: 14, fontWeight: '600', color: INK, marginBottom: 5 }, input: { borderWidth: 1, borderColor: '#b9c2ce', borderRadius: 8, padding: 12, fontSize: 16, color: INK, backgroundColor: '#fff' },
  btn: { backgroundColor: BRAND, borderWidth: 1, borderColor: BRAND, borderRadius: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 }, plain: { backgroundColor: '#fff', borderColor: '#b9c2ce' }, btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  tag: { alignSelf: 'flex-start', backgroundColor: '#e9edf2', color: '#3c465a', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3, fontSize: 13, fontWeight: '600', overflow: 'hidden', marginVertical: 5 }, tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: '#dbe1e8', backgroundColor: '#fff' }, tab: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center' }, back: { minHeight: 44, justifyContent: 'center' }, link: { color: BRAND, fontSize: 16, fontWeight: '600' },
})
