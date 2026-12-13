// Telling the person's speech from noise, for voice mode in both apps.
//
// With the microphone open, stray sound arrives as finished transcripts too: hall noise, people
// nearby, the tail of the app's own voice, and words a speech service invents from near-silence
// ("Hello.", "Thank you."). Treating those as the person's turn makes the app re-ask its question
// when nobody spoke. These checks run on the phone, before anything goes to the server.
//
//   junkKind(text, { pending, expectDigits, first })  -> 'junk' | 'greeting' | null
//   echoOf(text, recentLines)                          -> true when it is the app's own words
//
// Pure functions: no page, no network. Tested in test/core/voice-noise.test.js.

/** Lower case, no punctuation (Latin or Devanagari), single spaces. */
export function clean(text) {
  return String(text ?? '').toLowerCase()
    .replace(/[।॥.,!?;:"“”‘’'()[\]{}…\-–—_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const words = (text) => clean(text).split(' ').filter(Boolean);

// Fillers and stray words: on their own they are not a request.
const FILLER = new Set([
  'hello', 'helo', 'hallo', 'hi', 'hey', 'hii', 'hmm', 'hm', 'hmmm', 'mm', 'mhm', 'uh', 'um', 'umm', 'ah', 'aah', 'oh', 'ohh', 'eh',
  'ok', 'okay', 'okk', 'k', 'thank', 'thanks', 'you', 'bye', 'yeah', 'yes', 'yep', 'no', 'so', 'well', 'right', 'alright',
  'haan', 'han', 'haa', 'ha', 'ji', 'nahi', 'nahin', 'nhi', 'achha', 'acha', 'accha', 'theek', 'thik', 'hai', 'namaste', 'namaskar',
  'हम्म', 'हम', 'हं', 'हूँ', 'हूं', 'अच्छा', 'हाँ', 'हां', 'जी', 'ओके', 'हेलो', 'हैलो', 'हलो', 'थैंक', 'थैंक्स', 'यू', 'ठीक', 'है',
  'नमस्ते', 'नमस्कार', 'बाय', 'ना', 'नहीं',
]);
const GREETING = new Set(['hello', 'helo', 'hallo', 'hi', 'hey', 'hii', 'namaste', 'namaskar', 'हेलो', 'हैलो', 'हलो', 'नमस्ते', 'नमस्कार']);
const YES_NO = new Set(['yes', 'yeah', 'yep', 'no', 'ok', 'okay', 'haan', 'han', 'haa', 'ha', 'ji', 'theek', 'thik', 'nahi', 'nahin',
  'हाँ', 'हां', 'जी', 'ओके', 'ठीक', 'ना', 'नहीं', 'नही']);
const DIGIT_WORD = /^(\d+|zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple|ek|do|teen|char|chaar|paanch|panch|chhe|chhah|saat|aath|nau|shunya|sunya|एक|दो|तीन|चार|पांच|पाँच|छह|छः|सात|आठ|नौ|शून्य)$/;

/**
 * Whether a finished transcript is noise.
 * @param {string} text
 * @param {{ pending?: boolean, expectDigits?: boolean, first?: boolean }} ctx
 *   pending: a yes/no question is waiting (then "haan", "ok", "no" are real answers);
 *   expectDigits: the step asks for a number (then digits are real answers);
 *   first: nothing has been said yet since voice mode started (a greeting is then real).
 * @returns {'junk'|'greeting'|null}
 */
export function junkKind(text, { pending = false, expectDigits = false, first = false } = {}) {
  const ws = words(text);
  if (expectDigits && ws.some((w) => DIGIT_WORD.test(w))) return null;
  if (pending && ws.length && ws.length <= 4 && ws.some((w) => YES_NO.has(w))) return null;
  // Letters with their marks: Hindi vowel signs (ि ी ं) are marks, so "हिंदी" or "तीस" is not 2 letters.
  const letters = clean(text).replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  if (letters.length <= 2) return 'junk';
  if (ws.every((w) => FILLER.has(w))) {
    if (first && ws.some((w) => GREETING.has(w))) return 'greeting';
    return 'junk';
  }
  return null;
}

/**
 * Whether a transcript is the app hearing itself. Its words come back in the app's order:
 *  - two or three words: they are an exact run of one of the app's recent lines;
 *  - four or more: 60% or more of them come from one line, with a run of at least three in order.
 * A real question that only shares words ("where is my order" after "ask me where an order is")
 * is not an echo.
 * @param {string} text
 * @param {string[]} recent the app's last few spoken lines
 */
export function echoOf(text, recent) {
  const ws = words(text);
  if (ws.length < 2) return false;
  const joined = ws.join(' ');
  for (const line of recent ?? []) {
    const lw = words(line);
    if (!lw.length) continue;
    if (` ${lw.join(' ')} `.includes(` ${joined} `)) return true;
    if (ws.length < 4) continue;
    const set = new Set(lw);
    if (ws.filter((w) => set.has(w)).length / ws.length >= 0.6 && longestRun(ws, lw) >= 3) return true;
  }
  return false;
}

// The longest run of words that appears, in order and unbroken, in both lists.
function longestRun(a, b) {
  let best = 0;
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) {
      let k = 0;
      while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k += 1;
      if (k > best) best = k;
    }
  }
  return best;
}
