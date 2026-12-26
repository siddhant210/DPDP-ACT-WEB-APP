/** Starting points only. Each business must check that its purposes match what it really does. */
interface T { code: string; en: [string, string, string[]]; hi: [string, string, string[]]; clause?: string; ads?: boolean; days?: number }
const P = {
  service: { code: 'provide_service', en: ['Provide our service', 'Create your record and provide the service you asked for.', ['Name', 'Contact details', 'Service history']], hi: ['हमारी सेवा देना', 'आपका रिकॉर्ड बनाना और आपकी माँगी गई सेवा देना।', ['नाम', 'संपर्क विवरण', 'सेवा इतिहास']] },
  reminders: { code: 'reminders', en: ['Reminders and updates', 'Send reminders and important updates about your service.', ['Name', 'Email or mobile number']], hi: ['रिमाइंडर और सूचनाएँ', 'आपकी सेवा से जुड़े रिमाइंडर और ज़रूरी सूचनाएँ भेजना।', ['नाम', 'ईमेल या मोबाइल नंबर']] },
  marketing: { code: 'marketing', en: ['Offers and marketing', 'Send you offers and news. You can say no and still use our service.', ['Name', 'Email or mobile number', 'Interests']], hi: ['ऑफ़र और मार्केटिंग', 'आपको ऑफ़र और समाचार भेजना। मना करने पर भी आप हमारी सेवा ले सकते हैं।', ['नाम', 'ईमेल या मोबाइल नंबर', 'रुचियाँ']], ads: true, days: 730 },
  analytics: { code: 'analytics', en: ['Usage analytics', 'Study how you use our website or app to improve it.', ['Device details', 'Pages and features used']], hi: ['उपयोग विश्लेषण', 'सुधार के लिए यह समझना कि आप हमारी वेबसाइट या ऐप कैसे उपयोग करते हैं।', ['डिवाइस विवरण', 'उपयोग किए गए पेज और सुविधाएँ']], ads: true, days: 365 },
  payments: { code: 'payments', en: ['Payments and refunds', 'Take payments, give receipts and process refunds.', ['Name', 'Contact details', 'Payment reference']], hi: ['भुगतान और रिफ़ंड', 'भुगतान लेना, रसीद देना और रिफ़ंड करना।', ['नाम', 'संपर्क विवरण', 'भुगतान संदर्भ']] },
  legal: { code: 'legal_records', en: ['Records required by law', 'Keep and disclose records that a law requires us to give to the government.', ['Name', 'Transaction records']], hi: ['कानून द्वारा आवश्यक रिकॉर्ड', 'वे रिकॉर्ड रखना और देना जो कानून के अनुसार सरकार को देने आवश्यक हैं।', ['नाम', 'लेन-देन रिकॉर्ड']], clause: '7(d)', days: 2920 },
  treatment: { code: 'treatment', en: ['Medical care', 'Record your health history and provide consultation and treatment.', ['Name', 'Contact details', 'Date of birth', 'Health records']], hi: ['चिकित्सा देखभाल', 'आपका स्वास्थ्य इतिहास दर्ज करना और परामर्श व उपचार देना।', ['नाम', 'संपर्क विवरण', 'जन्म तिथि', 'स्वास्थ्य रिकॉर्ड']] },
  labs: { code: 'share_labs', en: ['Labs and specialists', 'Share relevant records with labs and specialists you are referred to.', ['Name', 'Test details', 'Health records']], hi: ['लैब और विशेषज्ञ', 'जिन लैब और विशेषज्ञों के पास आपको भेजा जाए, उनसे संबंधित रिकॉर्ड साझा करना।', ['नाम', 'जाँच विवरण', 'स्वास्थ्य रिकॉर्ड']] },
  emergency: { code: 'medical_emergency', en: ['Medical emergency', 'Respond to an emergency that threatens life or health.', ['Name', 'Health records', 'Emergency contact']], hi: ['चिकित्सा आपातकाल', 'जीवन या स्वास्थ्य के लिए खतरे वाली आपात स्थिति में सहायता करना।', ['नाम', 'स्वास्थ्य रिकॉर्ड', 'आपातकालीन संपर्क']], clause: '7(f)' },
  education: { code: 'education', en: ['Admission and learning', 'Manage admission, attendance, classes, exams and results.', ['Student name', 'Date of birth', 'Parent contact', 'Academic records']], hi: ['प्रवेश और शिक्षा', 'प्रवेश, उपस्थिति, कक्षा, परीक्षा और परिणाम का प्रबंधन करना।', ['विद्यार्थी का नाम', 'जन्म तिथि', 'अभिभावक का संपर्क', 'शैक्षणिक रिकॉर्ड']] },
  photos: { code: 'photos', en: ['Photos and videos', 'Publish photos or videos from events on our website and social media.', ['Photos', 'Videos', 'Name']], hi: ['फ़ोटो और वीडियो', 'कार्यक्रमों की फ़ोटो या वीडियो हमारी वेबसाइट और सोशल मीडिया पर प्रकाशित करना।', ['फ़ोटो', 'वीडियो', 'नाम']] },
  kyc: { code: 'kyc', en: ['Identity check (KYC)', 'Check your identity to open and run your account.', ['Name', 'Address', 'Date of birth', 'Identity document details']], hi: ['पहचान की जाँच (KYC)', 'आपका खाता खोलने और चलाने के लिए पहचान जाँचना।', ['नाम', 'पता', 'जन्म तिथि', 'पहचान दस्तावेज़ का विवरण']] },
  credit: { code: 'credit_check', en: ['Credit check', 'Check your credit history to decide on a loan or product you asked for.', ['Name', 'PAN', 'Income details', 'Credit report']], hi: ['क्रेडिट जाँच', 'आपके माँगे गए ऋण या उत्पाद पर निर्णय के लिए क्रेडिट इतिहास जाँचना।', ['नाम', 'पैन', 'आय विवरण', 'क्रेडिट रिपोर्ट']] },
  orders: { code: 'orders', en: ['Orders and delivery', 'Process your order, deliver it and handle returns.', ['Name', 'Address', 'Contact details', 'Order history']], hi: ['ऑर्डर और डिलीवरी', 'आपका ऑर्डर पूरा करना, पहुँचाना और वापसी संभालना।', ['नाम', 'पता', 'संपर्क विवरण', 'ऑर्डर इतिहास']] },
  employment: { code: 'employment', en: ['Employment', 'Manage attendance, salary, benefits and workplace security.', ['Name', 'Contact details', 'Bank details', 'Attendance']], hi: ['रोज़गार', 'उपस्थिति, वेतन, लाभ और कार्यस्थल सुरक्षा का प्रबंधन करना।', ['नाम', 'संपर्क विवरण', 'बैंक विवरण', 'उपस्थिति']], clause: '7(i)', days: 2920 },
  recruitment: { code: 'recruitment', en: ['Job application', 'Assess your application and contact you about this and similar jobs.', ['Name', 'Contact details', 'Resume', 'Interview notes']], hi: ['नौकरी आवेदन', 'आपके आवेदन का मूल्यांकन करना और इस या ऐसी नौकरियों के बारे में संपर्क करना।', ['नाम', 'संपर्क विवरण', 'बायोडाटा', 'साक्षात्कार नोट्स']], days: 365 },
  property: { code: 'property', en: ['Property enquiry', 'Find matching properties and arrange visits.', ['Name', 'Contact details', 'Budget and preferences']], hi: ['संपत्ति पूछताछ', 'उपयुक्त संपत्तियाँ खोजना और देखने की व्यवस्था करना।', ['नाम', 'संपर्क विवरण', 'बजट और पसंद']], days: 365 },
  booking: { code: 'booking', en: ['Bookings', 'Make and manage your travel, stay or table booking.', ['Name', 'Contact details', 'Travel or stay dates']], hi: ['बुकिंग', 'आपकी यात्रा, ठहरने या टेबल की बुकिंग करना और उसका प्रबंधन करना।', ['नाम', 'संपर्क विवरण', 'यात्रा या ठहरने की तिथियाँ']] },
  policy: { code: 'insurance_policy', en: ['Policy and claims', 'Issue your policy and settle claims.', ['Name', 'Contact details', 'Health or asset details', 'Nominee']], hi: ['पॉलिसी और दावे', 'आपकी पॉलिसी जारी करना और दावों का निपटान करना।', ['नाम', 'संपर्क विवरण', 'स्वास्थ्य या संपत्ति विवरण', 'नामित व्यक्ति']] },
  account: { code: 'account', en: ['Your account', 'Create your account, keep it secure and provide support.', ['Name', 'Email or mobile number', 'Login history']], hi: ['आपका खाता', 'आपका खाता बनाना, सुरक्षित रखना और सहायता देना।', ['नाम', 'ईमेल या मोबाइल नंबर', 'लॉगिन इतिहास']] },
  donation: { code: 'donations', en: ['Donations', 'Process your donation and give you a receipt.', ['Name', 'Contact details', 'PAN', 'Donation amount']], hi: ['दान', 'आपका दान स्वीकार करना और रसीद देना।', ['नाम', 'संपर्क विवरण', 'पैन', 'दान राशि']] },
} satisfies Record<string, T>
type K = keyof typeof P
export const INDUSTRIES: Record<string, { name: string; purposes: K[]; children?: boolean }> = {
  healthcare: { name: 'Clinic, hospital or pharmacy', purposes: ['treatment', 'labs', 'reminders', 'marketing', 'emergency', 'legal'], children: true },
  education: { name: 'School, college or coaching', purposes: ['education', 'payments', 'reminders', 'photos', 'marketing'], children: true },
  ecommerce: { name: 'Shop or e-commerce', purposes: ['orders', 'payments', 'marketing', 'analytics', 'legal'] },
  finance: { name: 'Bank, lender or fintech', purposes: ['kyc', 'credit', 'account', 'marketing', 'legal'] },
  insurance: { name: 'Insurance', purposes: ['policy', 'kyc', 'reminders', 'marketing', 'legal'] },
  hr: { name: 'Employer, HR or recruitment', purposes: ['recruitment', 'photos', 'employment', 'legal'] },
  realestate: { name: 'Real estate', purposes: ['property', 'payments', 'marketing', 'legal'] },
  hospitality: { name: 'Hotel, travel or restaurant', purposes: ['booking', 'payments', 'marketing', 'legal'] },
  software: { name: 'Software, app or website', purposes: ['account', 'reminders', 'analytics', 'marketing'] },
  fitness: { name: 'Gym, salon or wellness', purposes: ['service', 'payments', 'reminders', 'marketing'] },
  nonprofit: { name: 'NGO or association', purposes: ['donation', 'reminders', 'photos', 'legal'] },
  other: { name: 'Any other business', purposes: ['service', 'payments', 'reminders', 'marketing', 'legal'] },
}
export const templatePurposes = (industry: string): T[] => (INDUSTRIES[industry] ?? INDUSTRIES.other).purposes.map(k => P[k] as unknown as T)

export const SAFEGUARDS: [string, string, string][] = [
  ['encryption', 'Personal data is encrypted, masked or tokenised', 'Rule 6, s.8(5)'],
  ['access', 'Only people who need personal data can reach it, each with their own login', 'Rule 6, s.8(5)'],
  ['mfa', 'Two-step login is on for every system that holds personal data', 's.8(5)'],
  ['logs', 'Access to personal data is logged, reviewed and kept for at least one year', 'Rule 6'],
  ['backups', 'Backups exist and restoring them has been tested', 'Rule 6'],
  ['contracts', 'Every vendor that handles personal data has a signed contract', 's.8(2), Rule 6'],
  ['breach_plan', 'There is a breach plan and people know their role', 's.8(6)'],
  ['training', 'Staff are trained on personal data at least once a year', 's.8(4)'],
  ['updates', 'Computers, phones and servers are updated and protected', 's.8(5)'],
  ['minimum', 'We collect only the data each purpose needs', 's.6(1)'],
  ['erasure', 'We know every place data is stored and can erase it', 's.8(7)'],
  ['accuracy', 'We check data before using it for decisions or sharing it', 's.8(3)'],
]
export const DPIA_QUESTIONS: [string, string][] = [
  ['processing', 'What personal data is processed, whose is it, and why?'],
  ['necessity', 'Is every item necessary for the purpose? What could be left out?'],
  ['rights', 'How can people access, correct and erase their data, and withdraw consent?'],
  ['risks', 'What could go wrong for people, and how likely and serious is it?'],
  ['children', 'Could children or persons with disability be affected? How are they protected?'],
  ['vendors', 'Which vendors or countries receive the data, and under what contract?'],
  ['algorithms', 'Is any automated decision or algorithm used? How is unfair harm prevented?'],
  ['measures', 'What will reduce these risks, who will do it, and by when?'],
]
export const AUDIT_QUESTIONS: [string, string][] = [
  ['scope', 'Scope, period and method of this audit'], ['notice', 'Notices and consent records (sections 5 and 6)'], ['rights', 'Rights and grievances (sections 11 to 14)'],
  ['security', 'Security safeguards and vendor contracts (section 8)'], ['children', 'Children and persons with disability (section 9)'], ['retention', 'Retention and erasure (section 8(7))'],
  ['findings', 'Findings and their seriousness'], ['actions', 'Corrective actions, owners and dates'],
]
export const LEGITIMATE_USES: Record<string, string> = {
  '7(a)': 'Data given voluntarily for a specified purpose, with no objection', '7(b)': 'Government benefits, licences and services', '7(c)': 'Functions of the State under law',
  '7(d)': 'Disclosure to the State required by law', '7(e)': 'Complying with a judgment or order', '7(f)': 'Medical emergency', '7(g)': 'Epidemic or public health threat',
  '7(h)': 'Disaster or breakdown of public order', '7(i)': 'Employment, or protecting the employer from loss or liability',
}
