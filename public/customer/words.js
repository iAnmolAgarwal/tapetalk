// Every string of the customer shell, Welcome, sign-in, Orders and the order page, in English
// and Hindi. Taken from the approved prototypes (finale/design/customer-*); the few lines the
// prototypes did not need (real states such as "no price yet") are marked NEW.
// Garment and size names come from src/core (the same words as the tailor app: Trousers, Collar).
import { garmentName } from '/core/message.js';
import { fieldLabelFor } from '/core/garments.js';
import { numberToWords } from '/core/numbers.js';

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
    'p.mic': 'बोलिए या लिखिए। इस नंबर पर आपके दर्ज़ी ने जो ऑर्डर लिखे हैं, वे हम दिखाएँगे।', 'p.listen': 'सुन रही हूँ… दस अंक बोलिए',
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
    payTitle: (s) => `${s} को पैसे भेजें`, upiId: 'UPI आईडी', openUpi: 'मेरा UPI ऐप खोलें', copy: 'UPI आईडी कॉपी करें', copied: 'कॉपी हो गया',
    iPaid: 'मैंने पैसे भेज दिए',
    paidSaid: (a) => `आपने बताया कि ${a} चुका दिए। दुकान को दिख जाएगा। धन्यवाद।`,
    noUpi: 'इस दुकान ने अभी UPI आईडी नहीं जोड़ी है। कृपया दुकान पर पैसे दें।',
    scan: 'या किसी भी UPI ऐप से यह कोड स्कैन करें',
    measured: (d, s) => `${d} को ${s} में नाप लिया गया`, inches: 'सभी नाप इंच में', cms: 'सभी नाप सेंटीमीटर में',
    noSizes: 'इस कपड़े के नाप नहीं लिए गए।',
    seeAll: 'मेरे सारे ऑर्डर देखें',
    rateError: 'रेटिंग नहीं भेजी जा सकी। फिर कोशिश कीजिए।',
    paidError: 'दुकान को नहीं भेजा जा सका। फिर कोशिश कीजिए।',
    copyFail: 'कॉपी नहीं हुआ। ऊपर UPI आईडी को दबाकर रखें और कॉपी करें।',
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

/* ---------- voice mode: every line the app speaks (and shows in the strip) ---------- */
// Written as a friendly personal assistant talks: full, warm sentences, one or two per turn.
// A key that holds a list has variants: the first is used the first time (and preloaded), later
// turns take the next one, so repeated turns do not sound the same. Numbers, money and days are
// written for the ear ("one thousand two hundred rupees", "on Friday, the 19th"). The owner's
// copy of these lines is finale/reviews/voice-agent/customer/LINES.md.

const partOfDay = (h) => (h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : h >= 17 && h < 23 ? 'Good evening' : 'Hello');
const enList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const hiList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} और ${xs[xs.length - 1]}`);
const many = (g) => / and | और |, /.test(g);

/** Rupees for the ear: 1200 -> "one thousand two hundred rupees" / "बारह सौ रुपये". */
export function moneyWords(n, lang) {
  const v = Math.round(Math.abs(Number(n) || 0));
  return lang === 'hi' ? `${hiAmount(v)} रुपये` : `${enAmount(v)} ${v === 1 ? 'rupee' : 'rupees'}`;
}
function enAmount(v) {
  if (v >= 100000) return String(v);
  if (v < 100) return numberToWords(v, 'en');
  const th = Math.floor(v / 1000);
  const h = Math.floor((v % 1000) / 100);
  const r = v % 100;
  const out = [];
  if (th) out.push(`${numberToWords(th, 'en')} thousand`);
  if (h) out.push(`${numberToWords(h, 'en')} hundred`);
  if (r) out.push(`and ${numberToWords(r, 'en')}`);
  return out.join(' ');
}
function hiAmount(v) {
  if (v < 100) return numberToWords(v, 'hi');
  if (v === 150) return 'डेढ़ सौ';
  if (v === 250) return 'ढाई सौ';
  if (v < 10000) {
    const h = Math.floor(v / 100);
    const r = v % 100;
    return `${numberToWords(h, 'hi')} सौ${r ? ` ${numberToWords(r, 'hi')}` : ''}`;
  }
  if (v < 100000) {
    const th = Math.floor(v / 1000);
    const r = v % 1000;
    return `${numberToWords(th, 'hi')} हज़ार${r ? ` ${hiAmount(r)}` : ''}`;
  }
  return String(v);
}

const DAYS_FULL = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
};
const ordinal = (d) => `${d}${d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'}`;
/**
 * A promised day as people say it, from YYYY-MM-DD: "today", "tomorrow", "on Friday, the 19th" /
 * "आज", "कल", "शुक्रवार, 19 तारीख़". today is YYYY-MM-DD on India's calendar.
 */
export function dayWords(ymd, lang, today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ''));
  if (!m) return '';
  const d = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const t = Date.parse(`${today}T00:00:00Z`);
  const diff = Math.round((d - t) / 86400000);
  if (diff === 0) return lang === 'hi' ? 'आज' : 'today';
  if (diff === 1) return lang === 'hi' ? 'कल' : 'tomorrow';
  const wd = new Date(d).getUTCDay();
  return lang === 'hi' ? `${DAYS_FULL.hi[wd]}, ${+m[3]} तारीख़` : `on ${DAYS_FULL.en[wd]}, the ${ordinal(+m[3])}`;
}

// Hindi: "कुर्ता" bends to "कुर्ते" before की/का/में; most garment names do not change.
const OBLIQUE = { 'कुर्ता': 'कुर्ते', 'पजामा': 'पजामे', 'लहंगा': 'लहंगे' };
const obl = (g) => OBLIQUE[g] ?? g;
// Hindi size names that take की (feminine); the rest take का.
const FEM_FIELDS = ['लंबाई', 'छाती', 'कमर', 'बाजू', 'सीट', 'जांघ', 'मोहरी', 'आस्तीन'];
const kiKa = (f) => (FEM_FIELDS.includes(f) ? 'की' : 'का');

export const VOICE = {
  en: {
    btnOff: 'Talk to the app', btnOn: 'Voice on. Tap to turn off', btnSpeaking: 'Speaking. Tap to stop and listen',
    listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking',
    // The welcome, once per voice-mode start. hour: the phone's clock.
    welcomeIn: (name, hour) => `${partOfDay(hour)}${name ? `, ${name}` : ''}! Happy to help with your orders, your sizes, or finding a good tailor near you. What would you like?`,
    welcomeOut: (hour, askNumber) => `${partOfDay(hour)}, and welcome to tapetalk! I can find your orders, or a good tailor near you.${askNumber ? ' To see your orders, just tell me your mobile number.' : ''}`,
    next: {
      welcome: ['Would you like to see your orders, or find a tailor near you?', 'Shall I show your orders, or find a tailor near you?'],
      phone: ['To show your orders, I just need your mobile number. Please tell me the ten digits.', 'Could you tell me your ten digit mobile number?'],
      code: ["I've sent a six digit code to your phone. Please read it out to me.", 'Please read me the six digit code from your messages.'],
      orders: ['Here are your orders. You can ask me where an order is, or how much is left to pay.', 'These are your orders. Ask me about any of them, or about what you owe.'],
      order: ['This is your order. You can pay for it, rate it, or call your tailor.', 'Here is the order. I can help you pay, rate it, or call the tailor.'],
      sizes: ['These are your saved sizes. Ask me for any of them, like your kurta length.', 'Here are your sizes. Which one would you like to know?'],
      tailors: ["Here are tailors near you. Just say call, and I'll ring the first one for you.", 'These tailors are close by. Say call if you would like to ring the first one.'],
      tailor: ['Here is the tailor. Would you like me to call them?', 'This is the tailor. Shall I call them for you?'],
    },
    callAsk: (s) => `Want me to call ${s}?`,
    again: ['Sorry?'],
    greetBack: 'Hello there!',
    help: "I'm having trouble understanding you. You can also tap the buttons or type, whichever is easier.",
    micOff: "I can't hear you, because the microphone isn't available. The buttons still work as usual.",
    cancelled: ["No problem, I'll leave it.", "Okay, I won't do that."],
    yesNo: 'Shall I go ahead? Please say yes or no.',
    codeSent: 'Thank you.',
    signedIn: ["Thank you, you're signed in."],
    badCode: "Hmm, that code didn't match. Could you read it out once more?",
    phoneShort: (n) => `I have ${n} digits so far. Please tell me the rest of your number.`,
    digitsSoFar: (n) => `Got ${numberToWords(n, 'en')} digit${n === 1 ? '' : 's'}, go on.`,
    money: (n) => moneyWords(n, 'en'),
    noOrders: "I don't see any orders on this number yet. Would you like to find a tailor near you?",
    allDelivered: "All your orders have been delivered, so there's nothing waiting for you right now.",
    delivered: 'This order has already been delivered to you.',
    ready: [(g, s) => `Your ${g} from ${s} ${many(g) ? 'are' : 'is'} ready. You can collect ${many(g) ? 'them' : 'it'} any time.`,
      (g, s) => `Good news, your ${g} from ${s} ${many(g) ? 'are' : 'is'} ready to collect.`],
    by: [(g, s, d) => `Your ${g} from ${s} will be ready ${d}.`, (g, s, d) => `${s} will have your ${g} ready ${d}.`],
    booked: (g, s) => `Your ${g} order at ${s} is booked, and they are working on it.`,
    andDue: (amt) => ` You still have ${amt} to pay.`,
    noDue: ["You're all paid up. Nothing is due right now.", 'Nothing to pay right now, everything is settled.'],
    dueOne: (amt, s) => `You have ${amt} left to pay at ${s}. Just say pay if you'd like to pay now.`,
    dueMany: (total, parts) => `You have ${total} left to pay in all: ${enList(parts)}.`,
    duePart: (amt, s) => `${amt} at ${s}`,
    noSizes: "You don't have any sizes saved yet. Your tailor adds them when they measure you.",
    size: [(g, f, v) => `Your ${g} ${f.toLowerCase()} is ${v}.`, (g, f, v) => `The ${f.toLowerCase()} on your ${g} is ${v}.`],
    noSize: (g, f) => `I don't have a ${f.toLowerCase()} saved for your ${g}.`,
    noGarment: (g) => `I don't have any ${g} sizes saved yet.`,
    sizesAre: (g, list) => `Here are your ${g} sizes: ${list}.`,
    sizeItem: (f, v) => `${f.toLowerCase()} ${v}`,
    inches: 'inches', cms: 'centimetres',
    confirmPay: (amt, s) => `Shall I open your UPI app to pay ${amt} to ${s}? Please say yes or no.`,
    confirmCall: (s) => `Would you like me to call ${s}? Please say yes or no.`,
    whichPay: (parts) => `You owe ${enList(parts)}. Which one would you like to pay?`,
    whichRate: (shops) => `Which tailor would you like to rate, ${enList(shops).replace(/ and ([^,]*)$/, ' or $1')}?`,
    whichCall: (shops) => `Which tailor shall I call, ${enList(shops).replace(/ and ([^,]*)$/, ' or $1')}?`,
    noDueAt: (s) => `Nothing is due at ${s} right now.`,
    paying: 'Opening your UPI app now. Please finish the payment there.',
    noUpi: "This tailor hasn't set up UPI here, so please pay them at the shop.",
    calling: 'Calling them now.',
    noPhone: "Sorry, I don't have a phone number for this tailor.",
    rated: (n, s) => `Thank you! I've sent your ${numberToWords(n, 'en')} star rating${s ? ` for ${s}` : ''}.`,
    rateWhich: 'How many stars would you like to give, from one to five?',
    noRate: 'You can rate an order once it has been delivered to you.',
    alreadyRated: "You've already rated this order. Thank you for that!",
    noOrdersAt: (s) => `I don't see any orders with ${s}, so there's nothing to rate there.`,
    notDeliveredAt: (s) => `Your order with ${s} hasn't been delivered yet. You can rate it once you have it.`,
    ratedAt: (s) => `You've already rated your order with ${s}. Thank you for that!`,
    tailors: (list) => `The tailors nearest to you are ${enList(list)}.`,
    tailorsIn: (a, list) => `In ${a}, there's ${enList(list)}.`,
    bestIn: (s, r, a) => `The best rated tailor${a ? ` in ${a}` : ''} is ${s}, with ${r} stars.`,
    noneIn: (a, list) => `I couldn't find a tailor in ${a} yet. The nearest are ${enList(list)}.`,
    noTailors: "I couldn't find any tailors near you just now.",
    openOrder: (g, s) => `Here is your ${g} order from ${s}.`,
    noSuchOrder: "I couldn't find that order. Could you tell me the tailor or the garment?",
    lang: "Sure, I'll speak in English now.",
  },
  hi: {
    btnOff: 'बोलकर चलाइए', btnOn: 'आवाज़ चालू। बंद करने के लिए दबाइए', btnSpeaking: 'बोल रही है। रोककर सुनने के लिए दबाइए',
    listening: 'सुन रही है', thinking: 'सोच रही है', speaking: 'बोल रही है',
    welcomeIn: (name) => `नमस्ते${name ? ` ${name} जी` : ''}! मैं आपके ऑर्डर का हाल बता सकती हूँ, आपके नाप पढ़कर सुना सकती हूँ, या पास में कोई अच्छा दर्ज़ी ढूंढ सकती हूँ। बताइए, क्या करूँ?`,
    welcomeOut: (hour, askNumber) => `नमस्ते, tapetalk में आपका स्वागत है! मैं आपके ऑर्डर ढूंढ सकती हूँ, या पास में कोई अच्छा दर्ज़ी।${askNumber ? ' ऑर्डर देखने के लिए बस अपना मोबाइल नंबर बता दीजिए।' : ''}`,
    next: {
      welcome: ['क्या आप अपने ऑर्डर देखना चाहेंगे, या पास में कोई दर्ज़ी ढूंढें?', 'बताइए, आपके ऑर्डर दिखाऊँ, या पास का कोई दर्ज़ी ढूंढूँ?'],
      phone: ['आपके ऑर्डर दिखाने के लिए मुझे आपका मोबाइल नंबर चाहिए। अपना दस अंकों का नंबर बोलिए।', 'अपना दस अंकों का मोबाइल नंबर बता दीजिए।'],
      code: ['आपके फ़ोन पर छह अंकों का कोड भेजा है। वह कोड मुझे पढ़कर बता दीजिए।', 'मैसेज में आया छह अंकों का कोड बता दीजिए।'],
      orders: ['ये रहे आपके ऑर्डर। आप पूछ सकते हैं कि ऑर्डर कहाँ तक पहुँचा, या कितने पैसे बाकी हैं।', 'ये आपके ऑर्डर हैं। किसी के बारे में भी पूछिए, या बाकी पैसों के बारे में।'],
      order: ['यह आपका ऑर्डर है। आप पैसे भेज सकते हैं, रेटिंग दे सकते हैं, या दर्ज़ी को फ़ोन कर सकते हैं।', 'यह रहा ऑर्डर। पैसे भेजने, रेटिंग देने या दर्ज़ी को फ़ोन करने में मदद कर सकती हूँ।'],
      sizes: ['ये आपके सेव किए हुए नाप हैं। कोई भी नाप पूछिए, जैसे कुर्ते की लंबाई।', 'ये रहे आपके नाप। कौन सा नाप जानना चाहेंगे?'],
      tailors: ["ये आपके पास के दर्ज़ी हैं। पहले वाले को फ़ोन करना हो तो बस 'कॉल' कहिए।", "ये दर्ज़ी आपके पास ही हैं। फ़ोन लगाना हो तो 'कॉल' कहिए।"],
      tailor: ['ये रहे दर्ज़ी। क्या मैं इन्हें फ़ोन लगाऊँ?', "ये रहे दर्ज़ी। 'कॉल' कहिए, मैं फ़ोन लगा दूँगी।"],
    },
    callAsk: (s) => `क्या मैं ${s} को फ़ोन लगाऊँ?`,
    again: ['जी?'],
    greetBack: 'नमस्ते जी!',
    help: 'मुझे ठीक से समझ नहीं आ रहा। आप बटन दबाकर या टाइप करके भी काम कर सकते हैं, जो आसान लगे।',
    micOff: 'माइक नहीं मिल रहा, इसलिए मैं सुन नहीं पा रही। बटन पहले की तरह काम करेंगे।',
    cancelled: ['ठीक है, रहने देते हैं।', 'कोई बात नहीं, नहीं करते।'],
    yesNo: 'क्या मैं आगे बढ़ूँ? हाँ या ना कहिए।',
    codeSent: 'धन्यवाद।',
    signedIn: ['जी, आप साइन इन हो गए हैं।'],
    badCode: 'अरे, कोड सही नहीं लगा। एक बार फिर से बोलिए?',
    phoneShort: (n) => `अभी तक ${n} अंक मिले हैं। बाकी नंबर भी बता दीजिए।`,
    digitsSoFar: (n) => (n === 1 ? 'एक अंक मिला, आगे बोलिए।' : `${numberToWords(n, 'hi')} अंक मिल गए, आगे बोलिए।`),
    money: (n) => moneyWords(n, 'hi'),
    noOrders: 'इस नंबर पर अभी कोई ऑर्डर नहीं है। क्या पास में कोई दर्ज़ी ढूंढें?',
    allDelivered: 'आपके सारे ऑर्डर मिल चुके हैं, अभी कुछ भी बाकी नहीं है।',
    delivered: 'यह ऑर्डर आपको मिल चुका है।',
    ready: [(g, s) => `${s} पर आपका ऑर्डर तैयार है, इसमें ${g} ${many(g) ? 'हैं' : 'है'}। आप कभी भी ले सकते हैं।`,
      (g, s) => `अच्छी ख़बर है, ${s} पर आपका ${g} वाला ऑर्डर तैयार है।`],
    by: [(g, s, d) => `${s} पर आपका ${g} वाला ऑर्डर ${d === 'आज' ? 'आज' : `${d} तक`} तैयार हो जाएगा।`,
      (g, s, d) => `${s} आपका ${g} वाला ऑर्डर ${d === 'आज' ? 'आज' : `${d} तक`} तैयार कर देंगे।`],
    booked: (g, s) => `${s} पर आपका ${g} वाला ऑर्डर बुक है, और उस पर काम चल रहा है।`,
    andDue: (amt) => ` अभी ${amt} देने बाकी हैं।`,
    noDue: ['आपका पूरा हिसाब चुकता है, अभी कुछ नहीं देना है।', 'अभी कुछ भी देना बाकी नहीं है।'],
    dueOne: (amt, s) => `${s} पर आपके ${amt} बाकी हैं। अभी देना हो तो 'पैसे भेजो' कहिए।`,
    dueMany: (total, parts) => `कुल ${total} बाकी हैं: ${hiList(parts)}।`,
    duePart: (amt, s) => `${s} पर ${amt}`,
    noSizes: 'अभी आपका कोई नाप सेव नहीं है। दर्ज़ी नाप लेते समय इसे जोड़ देंगे।',
    size: [(g, f, v) => `आपके ${obl(g)} ${kiKa(f)} ${f} ${v} है।`, (g, f, v) => `${obl(g)} ${kiKa(f)} ${f} ${v} है।`],
    noSize: (g, f) => `आपके ${obl(g)} में ${f} का नाप सेव नहीं है।`,
    noGarment: (g) => `अभी ${obl(g)} का कोई नाप सेव नहीं है।`,
    sizesAre: (g, list) => `आपके ${obl(g)} के नाप: ${list}।`,
    sizeItem: (f, v) => `${f} ${v}`,
    inches: 'इंच', cms: 'सेंटीमीटर',
    confirmPay: (amt, s) => `क्या मैं ${s} को ${amt} भेजने के लिए UPI ऐप खोलूँ? हाँ या ना कहिए।`,
    confirmCall: (s) => `क्या मैं ${s} को फ़ोन लगाऊँ? हाँ या ना कहिए।`,
    whichPay: (parts) => `आपके ${hiList(parts)} बाकी हैं। किसे पैसे भेजूँ?`,
    whichRate: (shops) => `किस दर्ज़ी को रेटिंग देनी है, ${shops.join(' या ')}?`,
    whichCall: (shops) => `किसे फ़ोन लगाऊँ, ${shops.join(' या ')}?`,
    noDueAt: (s) => `${s} पर अभी कुछ भी बाकी नहीं है।`,
    paying: 'UPI ऐप खोल रही हूँ, पेमेंट वहीं पूरा कर लीजिए।',
    noUpi: 'इस दर्ज़ी ने यहाँ UPI नहीं जोड़ा है, पैसे दुकान पर ही दे दीजिए।',
    calling: 'फ़ोन लगा रही हूँ।',
    noPhone: 'माफ़ कीजिए, इस दर्ज़ी का फ़ोन नंबर मेरे पास नहीं है।',
    rated: (n, s) => `शुक्रिया! ${s ? `${s} के लिए ` : ''}आपकी ${numberToWords(n, 'hi')} स्टार की रेटिंग भेज दी है।`,
    rateWhich: 'आप कितने स्टार देना चाहेंगे, एक से पाँच तक?',
    noRate: 'ऑर्डर मिलने के बाद आप उसकी रेटिंग दे सकते हैं।',
    alreadyRated: 'इस ऑर्डर की रेटिंग आप पहले ही दे चुके हैं, शुक्रिया!',
    noOrdersAt: (s) => `${s} पर आपका कोई ऑर्डर नहीं दिख रहा, इसलिए वहाँ रेटिंग नहीं दे सकते।`,
    notDeliveredAt: (s) => `${s} वाला आपका ऑर्डर अभी मिला नहीं है। मिलने के बाद रेटिंग दे सकते हैं।`,
    ratedAt: (s) => `${s} वाले ऑर्डर की रेटिंग आप पहले ही दे चुके हैं, शुक्रिया!`,
    tailors: (list) => `आपके सबसे पास के दर्ज़ी हैं ${hiList(list)}।`,
    tailorsIn: (a, list) => `${a} में ${hiList(list)} हैं।`,
    bestIn: (s, r, a) => `${a ? `${a} में ` : ''}सबसे अच्छी रेटिंग ${s} की है, ${r} स्टार।`,
    noneIn: (a, list) => `${a} में अभी कोई दर्ज़ी नहीं मिला। सबसे पास ${hiList(list)} हैं।`,
    noTailors: 'अभी पास में कोई दर्ज़ी नहीं मिला।',
    openOrder: (g, s) => `यह रहा ${s} वाला आपका ऑर्डर, जिसमें ${g} है।`,
    noSuchOrder: 'वह ऑर्डर नहीं मिला। दर्ज़ी का नाम या कपड़ा बताइए?',
    lang: 'ठीक है, अब मैं हिंदी में बात करूँगी।',
  },
};
