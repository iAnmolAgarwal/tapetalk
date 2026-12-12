// Every string of the customer shell, Welcome, sign-in, Orders and the order page, in English
// and Hindi. Taken from the approved prototypes (finale/design/customer-*); the few lines the
// prototypes did not need (real states such as "no price yet") are marked NEW.
// Garment and size names come from src/core (the same words as the tailor app: Trousers, Collar).
import { garmentName } from '/core/message.js';
import { fieldLabelFor } from '/core/garments.js';

const DAY = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'] };
const MON = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};

export const WORDS = {
  en: {
    langName: 'English', other: 'हिंदी', otherLabel: 'हिंदी में बदलें', loading: 'Opening…',
    back: 'Back', close: 'Close', tabs: 'Main', nav: { orders: 'Orders', sizes: 'My sizes' },
    signOut: 'Sign out',
    // Welcome
    'w.h1': 'Your tailor', 'w.h2': 'remembers you.', 'w.s1': 'Your sizes are saved.', 'w.s2': 'Your order is on your phone.',
    'w.orders': 'See my orders', 'w.find': 'Find a tailor near me',
    'w.alt': 'A smiling tailor with a measuring tape round his neck hands a folded striped shirt to a smiling customer',
    // Phone step
    'p.q1': 'Your phone', 'p.q2': 'number?', 'p.help': "We'll show the orders your tailor booked for this number.", 'p.go': 'Continue',
    'p.mic': "Say it or type it. We'll show the orders your tailor booked for this number.", 'p.listen': 'Listening… say the ten digits',
    'p.noNum': "I didn't catch a number. Try again.", 'p.noMic': 'The mic is not available. Type the number.', 'p.micLabel': 'Say the number instead of typing',
    'p.bad': 'Type all ten digits of the number.', // NEW
    'p.wait': 'Please wait…', // NEW
    'p.again': 'Please sign in again.', // NEW: the session ended
    // Orders
    'o.title': 'Orders', count: (n) => (n === 1 ? '1 order' : `${n} orders`), countOf: (n, all) => `${n} of ${all} orders`,
    allT: 'All tailors', allG: 'All garments', pickT: 'Choose a tailor', pickG: 'Choose a garment',
    clearT: 'Show all tailors', clearG: 'Show all garments', filters: 'Filters',
    none: 'No orders match.', clearAll: 'Clear filters',
    empty: 'No orders yet for this number.', find: 'Find a tailor near me',
    readyC: 'Ready to collect', readyBy: (d) => `Ready by ${d}`, deliveredOn: (d) => `Delivered ${d}`,
    due: (a) => `${a} due`, paidW: 'Paid',
    open: (t, g, s, m) => `${t}, ${g}. ${s}${m ? `, ${m}` : ''}. Open order`,
    stage: ['Booked', 'Ready', 'Delivered'],
    // Order page
    hi1: (n) => (n ? `Hi ${n}, it’s` : 'Your order is'), ready: 'ready to collect.', booked: 'booked.',
    thanks1: 'Thank you,', thanks2: (n) => (n ? `${n}.` : 'for your order.'),
    backOrders: 'Back to orders', stepNow: (s) => `Stage: ${s}`,
    order: 'Your order', bill: 'Bill', showSizes: (g) => `Show ${g} sizes`,
    total: 'Total', advance: 'Advance', balance: 'Balance', paid: 'Paid',
    pay: (a) => `Pay ${a} by UPI`, call: (s) => `Call ${s}`,
    allPaid: 'All paid. Come and collect.',
    allPaidBooked: "All paid. We'll tell you when it's ready.", // NEW
    youPaid: (a, d) => `You told the shop you paid ${a}${d ? ` on ${d}` : ''}.`, // NEW
    rateBtn: 'Rate this order', rateTitle: 'How did it go?', send: 'Send rating',
    fit: 'Fit', fitQ: 'How well does it fit?', onTime: 'On time', onTimeQ: (d) => (d ? `Was it ready by ${d}?` : 'Was it ready when promised?'),
    yes: 'Yes', no: 'No', service: 'Service', serviceQ: 'How were you treated at the shop?', late: 'Late',
    rated: (s) => `Thanks for rating ${s}.`, starN: (n) => (n === 1 ? '1 star' : `${n} stars`),
    payTitle: (s) => `Pay ${s}`, upiId: 'UPI ID', openUpi: 'Open my UPI app', copy: 'Copy UPI ID', copied: 'Copied',
    iPaid: "I've paid", // from the old receipt page
    paidSaid: (a) => `You said you paid ${a}. The shop will see it. Thank you.`,
    noUpi: 'This shop has not added a UPI ID yet. Please pay at the shop.',
    scan: 'Or scan this with any UPI app',
    measured: (d, s) => `Measured on ${d} at ${s}`, inches: 'All sizes in inches', cms: 'All sizes in centimetres',
    noSizes: 'No sizes were taken for this garment.', // NEW
    seeAll: 'See all my orders', // NEW (the brief)
    rateError: 'Could not send the rating. Try again.', // NEW
    paidError: 'Could not send this to the shop. Try again.',
    copyFail: 'Could not copy. Press and hold the UPI ID above to copy it.', // NEW
    // Problems
    invalid: ['This link is not valid', 'Please ask the shop to send you a new link.'],
    expired: ['This link has expired', 'Please ask the shop to send you a new link.'],
    offline: ['Could not open your order', 'Check your internet connection and open the link again.'],
    gone: ['This order is not available', 'It may have been removed by the shop.'], // NEW
  },
  hi: {
    langName: 'हिंदी', other: 'English', otherLabel: 'Switch to English', loading: 'खुल रहा है…',
    back: 'वापस', close: 'बंद करें', tabs: 'मुख्य', nav: { orders: 'ऑर्डर', sizes: 'मेरे नाप' },
    signOut: 'साइन आउट',
    'w.h1': 'आपका दर्ज़ी', 'w.h2': 'आपको याद रखता है।', 'w.s1': 'आपके नाप सेव हैं।', 'w.s2': 'आपका ऑर्डर आपके फ़ोन पर है।',
    'w.orders': 'मेरे ऑर्डर देखें', 'w.find': 'पास का दर्ज़ी खोजें',
    'w.alt': 'गले में फीता डाले मुस्कुराता दर्ज़ी, मुस्कुराती ग्राहक को तह की हुई धारीदार कमीज़ दे रहा है',
    'p.q1': 'आपका फ़ोन', 'p.q2': 'नंबर?', 'p.help': 'इस नंबर पर आपके दर्ज़ी ने जो ऑर्डर लिखे हैं, वे हम दिखाएँगे।', 'p.go': 'आगे बढ़ें',
    'p.mic': 'बोलिए या लिखिए। इस नंबर पर आपके दर्ज़ी ने जो ऑर्डर लिखे हैं, वे हम दिखाएँगे।', 'p.listen': 'सुन रहा हूँ… दस अंक बोलिए',
    'p.noNum': 'नंबर समझ नहीं आया। फिर बोलिए।', 'p.noMic': 'माइक नहीं चल रहा। नंबर लिखिए।', 'p.micLabel': 'लिखने की जगह नंबर बोलिए',
    'p.bad': 'नंबर के पूरे दस अंक लिखिए।',
    'p.wait': 'रुकिए…',
    'p.again': 'कृपया फिर से साइन इन करें।',
    'o.title': 'ऑर्डर', count: (n) => `${n} ऑर्डर`, countOf: (n, all) => `${all} में से ${n} ऑर्डर`,
    allT: 'सभी टेलर', allG: 'सभी कपड़े', pickT: 'टेलर चुनें', pickG: 'कपड़ा चुनें',
    clearT: 'सभी टेलर दिखाएँ', clearG: 'सभी कपड़े दिखाएँ', filters: 'फ़िल्टर',
    none: 'कोई ऑर्डर नहीं मिला।', clearAll: 'फ़िल्टर हटाएँ',
    empty: 'इस नंबर पर अभी कोई ऑर्डर नहीं है।', find: 'पास का दर्ज़ी खोजें',
    readyC: 'लेने के लिए तैयार', readyBy: (d) => `${d} तक तैयार`, deliveredOn: (d) => `${d} को डिलीवर`,
    due: (a) => `${a} बाकी`, paidW: 'चुका दिया',
    open: (t, g, s, m) => `${t}, ${g}। ${s}${m ? `, ${m}` : ''}। ऑर्डर खोलें`,
    stage: ['बुक', 'तैयार', 'डिलीवर'],
    hi1: (n) => (n ? `नमस्ते ${n}, ऑर्डर` : 'आपका ऑर्डर'), ready: 'तैयार है।', booked: 'बुक हो गया है।',
    thanks1: 'धन्यवाद,', thanks2: (n) => (n ? `${n}।` : 'ऑर्डर के लिए।'),
    backOrders: 'ऑर्डर पर वापस', stepNow: (s) => `अभी: ${s}`,
    order: 'आपका ऑर्डर', bill: 'बिल', showSizes: (g) => `${g} के नाप देखें`,
    total: 'कुल', advance: 'एडवांस', balance: 'बाकी', paid: 'चुका दिया',
    pay: (a) => `UPI से ${a} चुकाएँ`, call: (s) => `${s} को कॉल करें`,
    allPaid: 'पूरा पैसा मिल गया। आकर ले जाएँ।',
    allPaidBooked: 'पूरा पैसा मिल गया। तैयार होने पर बताएँगे।',
    youPaid: (a, d) => `आपने दुकान को बताया कि आपने ${a} चुका दिए${d ? ` (${d})` : ''}।`,
    rateBtn: 'इस ऑर्डर को रेट करें', rateTitle: 'कैसा रहा?', send: 'रेटिंग भेजें',
    fit: 'फ़िटिंग', fitQ: 'कितनी अच्छी फ़िट है?', onTime: 'समय पर', onTimeQ: (d) => (d ? `क्या ${d} तक तैयार था?` : 'क्या वादे के समय पर तैयार था?'),
    yes: 'हाँ', no: 'नहीं', service: 'सेवा', serviceQ: 'दुकान पर व्यवहार कैसा रहा?', late: 'देर से',
    rated: (s) => `${s} को रेटिंग देने के लिए धन्यवाद।`, starN: (n) => `${n} स्टार`,
    payTitle: (s) => `${s} को पैसे भेजें`, upiId: 'UPI ID', openUpi: 'मेरा UPI ऐप खोलें', copy: 'UPI ID कॉपी करें', copied: 'कॉपी हो गया',
    iPaid: 'मैंने पैसे भेज दिए',
    paidSaid: (a) => `आपने बताया कि ${a} चुका दिए। दुकान को दिख जाएगा। धन्यवाद।`,
    noUpi: 'इस दुकान ने अभी UPI ID नहीं जोड़ी है। कृपया दुकान पर पैसे दें।',
    scan: 'या किसी भी UPI ऐप से यह कोड स्कैन करें',
    measured: (d, s) => `${d} को ${s} में नाप लिया गया`, inches: 'सभी नाप इंच में', cms: 'सभी नाप सेंटीमीटर में',
    noSizes: 'इस कपड़े के नाप नहीं लिए गए।',
    seeAll: 'मेरे सारे ऑर्डर देखें',
    rateError: 'रेटिंग नहीं भेजी जा सकी। फिर कोशिश कीजिए।',
    paidError: 'दुकान को नहीं भेजा जा सका। फिर कोशिश कीजिए।',
    copyFail: 'कॉपी नहीं हुआ। ऊपर UPI ID को दबाकर रखें और कॉपी करें।',
    invalid: ['यह लिंक सही नहीं है', 'कृपया दुकान से नया लिंक भेजने को कहें।'],
    expired: ['इस लिंक की समय सीमा खत्म हो गई है', 'कृपया दुकान से नया लिंक भेजने को कहें।'],
    offline: ['आपका ऑर्डर नहीं खुल सका', 'इंटरनेट देखिए और लिंक फिर से खोलिए।'],
    gone: ['यह ऑर्डर अब नहीं है', 'हो सकता है दुकान ने इसे हटा दिया हो।'],
  },
};

/** "Fri 18 Dec" / "शुक्र 18 दिसंबर" from YYYY-MM-DD (a calendar day). withDay=false: "18 Dec". */
export function ymdText(ymd, lang, withDay = true) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${withDay ? `${DAY[lang][d.getUTCDay()]} ` : ''}${+m[3]} ${MON[lang][+m[2] - 1]}`;
}

/** The same from a server time, on India's calendar. */
export function isoText(iso, lang, withDay = true) {
  const t = Date.parse(iso ?? '');
  if (Number.isNaN(t)) return '';
  return ymdText(new Date(t + 5.5 * 3600 * 1000).toISOString().slice(0, 10), lang, withDay);
}

/** "₹1,300", Indian grouping. */
export function rupees(n) {
  const w = String(Math.round(Math.abs(Number(n) || 0)));
  const last3 = w.slice(-3);
  const rest = w.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `₹${rest ? `${rest},${last3}` : last3}`;
}

/** A size as the tailor saved it: inches in quarters ("24½"), centimetres as cm, one decimal at most ("101.6"). */
export function sizeText(v, unit = 'in') {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  return unit === 'cm' ? String(Math.round(v * 10) / 10) : frac(v);
}

/** 24.5 -> "24½" (quarters as the tailor app shows them). */
export function frac(v) {
  const w = Math.floor(v);
  const f = Math.round((v - w) * 4);
  if (f === 4) return String(w + 1);
  return f === 0 ? String(w) : `${w || ''}${['', '¼', '½', '¾'][f]}`;
}

// Garments the server takes that the shared tables may not name yet.
const MORE_GARMENTS = {
  churidar: { en: 'Churidar', hi: 'चूड़ीदार' },
  petticoat: { en: 'Petticoat', hi: 'पेटीकोट' },
  lehenga: { en: 'Lehenga', hi: 'लहंगा' },
  coat: { en: 'Coat', hi: 'कोट' },
};
export const gName = (g, lang) => {
  const name = garmentName(g, lang);
  return name === String(g ?? '') && MORE_GARMENTS[g] ? MORE_GARMENTS[g][lang === 'hi' ? 'hi' : 'en'] : name;
};
export const fName = (g, f, lang) => fieldLabelFor(g, f)[lang] ?? f;
