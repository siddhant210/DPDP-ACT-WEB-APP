export const LANGUAGES: Record<string, string> = {
  en: 'English', as: 'অসমীয়া', bn: 'বাংলা', brx: 'बड़ो', doi: 'डोगरी', gu: 'ગુજરાતી', hi: 'हिन्दी', kn: 'ಕನ್ನಡ', ks: 'کٲشُر', gom: 'कोंकणी', mai: 'मैथिली', ml: 'മലയാളം',
  mni: 'মৈতৈলোন্', mr: 'मराठी', ne: 'नेपाली', or: 'ଓଡ଼ିଆ', pa: 'ਪੰਜਾਬੀ', sa: 'संस्कृतम्', sat: 'ᱥᱟᱱᱛᱟᱲᱤ', sd: 'سنڌي', ta: 'தமிழ்', te: 'తెలుగు', ur: 'اردو',
}
export const isRtl = (l: string) => ['ur', 'ks', 'sd'].includes(l)

const en = {
  title: 'Your data, your choice', language: 'Language', notice: 'Privacy notice', version: 'Notice version',
  what: 'Personal data', retention: 'Kept for up to', days: 'days after your last contact with us', shared: 'Shared with', nobody: 'Nobody outside this organisation',
  needConsent: 'We ask your permission for', optional: 'Tick only what you agree to. Nothing is ticked for you.',
  noConsent: 'We use this data without consent, as the law allows', clause: 'Legal basis: section',
  withdrawHow: 'You can withdraw your consent at any time on this same page, as easily as you gave it. Withdrawal does not undo what was lawfully done before.',
  rightsHow: 'On this page you can also see your data, correct it, ask us to erase it, nominate someone to act for you, or raise a grievance.',
  boardHow: 'If we do not resolve your grievance, you can complain to the Data Protection Board of India:',
  contactHow: 'Questions about your personal data:', dpo: 'Data Protection Officer',
  start: 'Continue: give, change or withdraw consent', contact: 'Your email or mobile number', sendCode: 'Send code', code: '6-digit code', verify: 'Verify', codeSent: 'If the address is correct, a code is on its way.',
  name: 'Your full name', who: 'This consent is for', adult: 'Myself (18 or older)', child: 'A child under 18', disability: 'A person with a disability for whom I am the lawful guardian',
  personName: 'Full name of the child or person', relationship: 'Your relationship', guardianDeclare: 'I am an adult and the parent or lawful guardian of this person.',
  guardianPending: 'We must check that you are the parent or lawful guardian before we use this data. The organisation will contact you.',
  noTracking: 'Not available for children', save: 'Save my choices', withdrawAll: 'Withdraw all consent', myChoices: 'My choices', granted: 'Agreed', declined: 'Not agreed', withdrawn: 'Withdrawn',
  saved: 'Saved. Your receipt is ready.', receipt: 'Download receipt', myData: 'See my data', requests: 'My requests', newRequest: 'New request',
  access: 'Send me a copy of my data', correction: 'Correct or update my data', erasure: 'Erase my data', nomination: 'Nominate someone to act for me if I die or cannot act', grievance: 'Raise a grievance',
  details: 'Details', nomineeName: "Nominee's full name", nomineeContact: "Nominee's email or mobile", submit: 'Submit', answerBy: 'Answer due by', answer: 'Answer', signOut: 'Sign out', people: 'People you manage', addPerson: 'Add another person',
  birth: 'Date of birth of the person this consent is for', birthWhy: 'Only used to check age. An adult’s date is not kept.', verifyNow: 'Verify now',
  updated: 'This notice has changed since you last chose. Please review it.',
}
export type StringKey = keyof typeof en

const hi: Record<StringKey, string> = {
  title: 'आपका डेटा, आपकी पसंद', language: 'भाषा', notice: 'गोपनीयता सूचना', version: 'सूचना संस्करण',
  what: 'व्यक्तिगत डेटा', retention: 'अधिकतम रखने की अवधि', days: 'दिन, हमसे आपके अंतिम संपर्क के बाद', shared: 'किसके साथ साझा', nobody: 'इस संस्था के बाहर किसी के साथ नहीं',
  needConsent: 'हम इनके लिए आपकी अनुमति माँगते हैं', optional: 'केवल वही चुनें जिससे आप सहमत हैं। पहले से कुछ भी चुना हुआ नहीं है।',
  noConsent: 'कानून की अनुमति से हम यह डेटा बिना सहमति के उपयोग करते हैं', clause: 'कानूनी आधार: धारा',
  withdrawHow: 'आप इसी पेज पर कभी भी अपनी सहमति उतनी ही आसानी से वापस ले सकते हैं जितनी आसानी से दी थी। इससे पहले कानूनी रूप से हुए कार्य पर असर नहीं पड़ता।',
  rightsHow: 'इस पेज पर आप अपना डेटा देख सकते हैं, सुधार सकते हैं, मिटाने के लिए कह सकते हैं, अपनी ओर से किसी को नामित कर सकते हैं या शिकायत दर्ज कर सकते हैं।',
  boardHow: 'यदि हम आपकी शिकायत का समाधान न करें, तो आप भारतीय डेटा संरक्षण बोर्ड से शिकायत कर सकते हैं:',
  contactHow: 'अपने व्यक्तिगत डेटा से जुड़े प्रश्नों के लिए:', dpo: 'डेटा संरक्षण अधिकारी',
  start: 'आगे बढ़ें: सहमति दें, बदलें या वापस लें', contact: 'आपका ईमेल या मोबाइल नंबर', sendCode: 'कोड भेजें', code: '6 अंकों का कोड', verify: 'सत्यापित करें', codeSent: 'यदि पता सही है, तो कोड भेजा जा रहा है।',
  name: 'आपका पूरा नाम', who: 'यह सहमति किसके लिए है', adult: 'मेरे लिए (18 वर्ष या अधिक)', child: '18 वर्ष से कम आयु के बच्चे के लिए', disability: 'दिव्यांग व्यक्ति के लिए, जिसका मैं विधिक अभिभावक हूँ',
  personName: 'बच्चे या व्यक्ति का पूरा नाम', relationship: 'आपका संबंध', guardianDeclare: 'मैं वयस्क हूँ और इस व्यक्ति का माता-पिता या विधिक अभिभावक हूँ।',
  guardianPending: 'इस डेटा के उपयोग से पहले हमें जाँचना होगा कि आप माता-पिता या विधिक अभिभावक हैं। संस्था आपसे संपर्क करेगी।',
  noTracking: 'बच्चों के लिए उपलब्ध नहीं', save: 'मेरी पसंद सहेजें', withdrawAll: 'सभी सहमति वापस लें', myChoices: 'मेरी पसंद', granted: 'सहमत', declined: 'असहमत', withdrawn: 'वापस ली गई',
  saved: 'सहेजा गया। आपकी रसीद तैयार है।', receipt: 'रसीद डाउनलोड करें', myData: 'मेरा डेटा देखें', requests: 'मेरे अनुरोध', newRequest: 'नया अनुरोध',
  access: 'मुझे मेरे डेटा की प्रति भेजें', correction: 'मेरा डेटा सुधारें या अद्यतन करें', erasure: 'मेरा डेटा मिटाएँ', nomination: 'मेरी मृत्यु या अक्षमता पर मेरी ओर से कार्य करने के लिए किसी को नामित करें', grievance: 'शिकायत दर्ज करें',
  details: 'विवरण', nomineeName: 'नामित व्यक्ति का पूरा नाम', nomineeContact: 'नामित व्यक्ति का ईमेल या मोबाइल', submit: 'जमा करें', answerBy: 'उत्तर की अंतिम तिथि', answer: 'उत्तर', signOut: 'साइन आउट', people: 'आपके द्वारा प्रबंधित लोग', addPerson: 'एक और व्यक्ति जोड़ें',
  birth: 'जिस व्यक्ति के लिए यह सहमति है उसकी जन्म तिथि', birthWhy: 'केवल उम्र जाँचने के लिए। वयस्क की तिथि रखी नहीं जाती।', verifyNow: 'अभी सत्यापित करें',
  updated: 'आपकी पिछली पसंद के बाद यह सूचना बदल गई है। कृपया इसे फिर से देखें।',
}
/** Languages with built-in standard wording. For any other, the business adds its own reviewed translation. */
export const STRINGS: Record<string, Record<StringKey, string>> = { en, hi }

export const translator = (lang: string, own: Partial<Record<StringKey, string>> = {}) =>
  (k: StringKey) => own[k]?.trim() || STRINGS[lang]?.[k] || en[k]
