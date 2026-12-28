/** Common places where businesses keep personal data. Purposes that the business does not have are left out. */
type Kind = 'software' | 'cloud' | 'device' | 'paper' | 'other'
export const ASSET_KINDS: Record<Kind, string> = { software: 'Software or app', cloud: 'Cloud storage or email', device: 'Computer, phone or camera', paper: 'Paper files', other: 'Other' }
type Place = [name: string, kind: Kind, purposes: string[], erase: string]
const COMMON: Place[] = [
  ['Office email', 'cloud', ['*'], 'Search for the person’s name and contact. Delete the messages, then empty the bin.'],
  ['Office phones and WhatsApp', 'device', ['provide_service', 'reminders', 'marketing', 'booking', 'property', 'orders', 'treatment', 'education'], 'Delete the contact and the chat on every office phone.'],
  ['Billing and accounts software', 'software', ['payments', 'legal_records', 'orders', 'donations'], 'Keep invoices that tax law needs. Remove other details.'],
  ['Marketing list', 'software', ['marketing', 'reminders'], 'Remove the person from every list. Keep only what is needed not to message them again.'],
]
const SPECIAL: Record<string, Place[]> = {
  healthcare: [['Patient records software', 'software', ['treatment', 'share_labs', 'medical_emergency'], 'Check medical record rules first. Then delete the patient file.'], ['Paper case files', 'paper', ['treatment'], 'Shred the file and note the date.']],
  education: [['Student management software', 'software', ['education', 'payments'], 'Keep results that the board needs. Delete the rest.'], ['Admission forms', 'paper', ['education'], 'Shred the form and note the date.'], ['Event photos and videos', 'cloud', ['photos'], 'Delete the files and take down posts.']],
  ecommerce: [['Online shop and orders', 'software', ['orders', 'payments'], 'Delete the customer account.'], ['Website analytics', 'software', ['analytics'], 'Delete the visitor’s data in the analytics tool.']],
  finance: [['Loan or account system', 'software', ['kyc', 'credit_check', 'account'], 'Check KYC retention rules first. Then delete the file.'], ['KYC documents', 'cloud', ['kyc'], 'Check KYC retention rules first. Then delete the copies.']],
  insurance: [['Policy and claims system', 'software', ['insurance_policy', 'kyc'], 'Check policy retention rules first. Then delete the file.']],
  hr: [['HR and salary software', 'software', ['employment'], 'Keep records that labour and tax law need. Delete the rest.'], ['Job applications', 'cloud', ['recruitment'], 'Delete the resume and notes.']],
  realestate: [['Enquiry list (CRM)', 'software', ['property', 'marketing'], 'Delete the enquiry.']],
  hospitality: [['Booking system', 'software', ['booking', 'payments'], 'Delete the guest profile.'], ['Guest register', 'paper', ['booking'], 'Keep for the period local rules need, then shred.']],
  software: [['App database', 'software', ['account'], 'Delete the user account and its data.'], ['Analytics tool', 'software', ['analytics'], 'Delete the user’s data in the analytics tool.']],
  fitness: [['Member software', 'software', ['provide_service', 'payments'], 'Delete the member profile.']],
  nonprofit: [['Donor list', 'software', ['donations', 'reminders'], 'Keep receipts that tax law needs. Delete the rest.']],
}
interface P { code: string; name: string; data_items: string[]; processor_ids: string[]; active: boolean }
export interface Asset { name: string; processor_id: string | null; country: string; data_items: string[]; purpose_codes: string[] }
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function suggestedAssets(industry: string, purposes: P[]) {
  const active = purposes.filter(p => p.active)
  return [...(SPECIAL[industry] ?? []), ...COMMON].map(([name, kind, codes, erase]) => {
    const ps = active.filter(p => codes.includes('*') ? !['analytics', 'photos'].includes(p.code) : codes.includes(p.code))
    return { name, kind, erase_steps: erase, purpose_codes: ps.map(p => p.code), data_items: [...new Set(ps.flatMap(p => p.data_items))] }
  }).filter(a => a.purpose_codes.length)
}

/** Compares the data map with the notice, because a notice that misses real use is not valid notice. */
export function mapGaps(assets: Asset[], purposes: P[], vendors: { id: string; name: string }[]) {
  const out: string[] = [], active = purposes.filter(p => p.active)
  for (const p of active) {
    const places = assets.filter(a => a.purpose_codes.includes(p.code))
    if (!places.length) { out.push(`Say where you keep the data for “${p.name}”.`); continue }
    const missing = p.data_items.filter(i => !places.some(a => a.data_items.some(x => same(x, i))))
    if (missing.length) out.push(`“${p.name}” uses ${missing.join(', ')}, but no place on this map holds it.`)
  }
  for (const a of assets) {
    const ps = active.filter(p => a.purpose_codes.includes(p.code))
    if (!ps.length) { out.push(`“${a.name}” has no purpose. Link one, or stop keeping this data.`); continue }
    const extra = a.data_items.filter(i => !ps.some(p => p.data_items.some(x => same(x, i))))
    if (extra.length) out.push(`“${a.name}” holds ${extra.join(', ')}, which your notice does not mention for its purposes.`)
    const v = a.processor_id && vendors.find(x => x.id === a.processor_id)
    if (v) for (const p of ps) if (!p.processor_ids.includes(v.id)) out.push(`“${p.name}” data is kept with ${v.name}, but that purpose does not list ${v.name} as a vendor.`)
  }
  return out
}

const FIND: [RegExp, string][] = [
  [/a+dhaa?r|\buid(ai)?\b/i, 'Aadhaar number'], [/\bpan\b|pan.?(no|num|card)/i, 'PAN'], [/passport/i, 'Passport number'], [/voter|epic.?no/i, 'Voter ID'], [/driv.*licen|\bdl.?no/i, 'Driving licence'],
  [/father|mother|parent|guardian|spouse|nominee/i, 'Family or nominee details'], [/birth|\bdob\b|\bage\b/i, 'Date of birth'], [/gender|\bsex\b/i, 'Gender'],
  [/e-?mail/i, 'Email'], [/phone|mobile|whats.?app|contact.?(no|num)|\bcell\b/i, 'Mobile number'], [/address|\bcity\b|pin.?code|postal|\bzip\b/i, 'Address'],
  [/account.?(no|num)|ifsc|\bbank|\bupi\b/i, 'Bank details'], [/card.?(no|num)|\bcvv\b/i, 'Card details'], [/salary|income|\bctc\b/i, 'Income details'],
  [/health|disease|diagnos|medic|blood|allerg|prescription/i, 'Health records'], [/religion|caste|community/i, 'Religion or caste'], [/photo|selfie|\bimage\b/i, 'Photos'], [/finger|\bface|iris|biometric/i, 'Biometric data'],
  [/\bip\b|device|\bimei\b|cookie/i, 'Device details'], [/\blat(itude)?\b|\blon(g|gitude)?\b|location|\bgps\b/i, 'Location'], [/password|\bpin\b|\botp\b/i, 'Password or PIN'], [/\bname\b|first.?name|last.?name|surname/i, 'Name'],
]
/** Finds likely personal data from the column headings of a spreadsheet or database. Only a first guess. */
export function findPersonalData(headings: string) {
  const cols = headings.split(/[\t,;|\n]/).map(c => c.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/["'_.-]+/g, ' ').trim()).filter(Boolean)
  return [...new Set(cols.flatMap(c => FIND.find(([re]) => re.test(c))?.[1] ?? []))]
}
