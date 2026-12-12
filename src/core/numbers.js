/**
 * Spoken numbers to values.
 *
 * Handles digits, English number words, and Hindi number words written in
 * Devanagari or in Latin letters (with the spelling variants a speech
 * recogniser or a hurried typist produces). Also holds the shared tokenizer,
 * because every other core module needs to read words the same way.
 */

// ---------------------------------------------------------------------------
// Text normalisation and tokens
// ---------------------------------------------------------------------------

const FRACTION_CHARS = { '½': '1/2', '¼': '1/4', '¾': '3/4' };

/**
 * Bring Devanagari and Latin text to one canonical spelling.
 * Drops accents and the nukta, folds chandrabindu into anusvara, turns a
 * nasal half-letter before a consonant into anusvara (पन्द्रह -> पंद्रह) and
 * converts Devanagari digits to ASCII.
 * @param {string} text
 * @returns {string}
 */
export function normalizeScript(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-़ͯ​-‍]/g, '')
    .normalize('NFC')
    .replace(/ँ/g, 'ं')
    .replace(/[ङञणनम]्(?=[क-ह])/g, 'ं')
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}

/**
 * A loose spelling key for Hindi written in Latin letters, so that
 * chhati/chati/chaati, untees/untis and sawa/sava compare equal.
 * @param {string} word lower-case Latin word
 * @returns {string}
 */
export function phoneticKey(word) {
  return word
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'au')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/chch|cch|chh/g, 'ch')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/([aeiou])h$/, '$1');
}

/**
 * @typedef {{ raw: string, norm: string, key: string }} Token
 * raw keeps the speaker's casing (for names and notes), norm is lower-case
 * and normalised, key is the lookup key (phonetic for Latin words).
 */

/**
 * Build a token from one word that is already split.
 * @param {string} word
 * @returns {Token}
 */
export function makeToken(word) {
  const raw = normalizeScript(word);
  const norm = raw.toLowerCase();
  const key = /^[a-z]+$/.test(norm) ? phoneticKey(norm) : norm;
  return { raw, norm, key };
}

/**
 * Split an utterance into tokens. Punctuation is dropped except a decimal
 * point or a fraction slash between digits; numbers glued to words are split
 * apart ("chest40" -> "chest 40", "17½" -> "17 1/2").
 * @param {string} text
 * @returns {Token[]}
 */
export function tokenize(text) {
  let s = normalizeScript(text).replace(/[½¼¾]/g, (c) => ` ${FRACTION_CHARS[c]} `);
  // Grouping commas in an amount, Indian or Western: "1,300", "1,00,000", "12,500".
  s = s.replace(/(?<![\d,])\d{1,3}(?:,\d{2})*,\d{3}(?![\d,])/g, (m) => m.replace(/,/g, ''));
  s = s.replace(/(\d)\.(?=\d)/g, '$1\u0001').replace(/(\d)\/(?=\d)/g, '$1\u0002');
  // Recognisers sometimes put a space around the point: "40. 5", "40 .5".
  s = s.replace(/(\d)[ \t]*\.[ \t]*(\d)(?!\d)/g, '$1\u0001$2');
  s = s.replace(/[^\p{L}\p{M}\p{N}\u0001\u0002\s]/gu, ' ');
  s = s.replace(/\u0001/g, '.').replace(/\u0002/g, '/');
  s = s.replace(/(\d)(?=[\p{L}])/gu, '$1 ').replace(/([\p{L}\p{M}])(?=\d)/gu, '$1 ');
  return s.split(/\s+/).filter(Boolean).map(makeToken);
}

/**
 * A run of text that tokenize() never joins to its neighbours: a word, or a
 * number with a spaced decimal point ("40. 5"), which tokenize() reads as one.
 */
const CHUNK = /(?:\d[ \t]*\.[ \t]*(?=\d(?!\d))|\S)+/gu;

/**
 * @typedef {Token & { start: number, end: number, seg: number }} PlacedToken
 * start/end are character offsets into the text (end exclusive); seg counts
 * the line breaks (pauses) before the token.
 */

/**
 * tokenize(), with each token's place in the original text. A line break
 * marks a pause between two stretches of speech; the tokens are the same as
 * tokenize() gives for the whole text.
 * @param {string} text
 * @returns {PlacedToken[]}
 */
export function tokenizeWithOffsets(text) {
  const src = String(text ?? '');
  const out = [];
  let seg = 0;
  let last = 0;
  for (const m of src.matchAll(CHUNK)) {
    if (src.slice(last, m.index).includes('\n') && out.length) seg += 1;
    last = m.index + m[0].length;
    const toks = tokenize(m[0]);
    // Place each token inside its chunk when the chunk's spelling allows it.
    const plain = normalizeScript(m[0]);
    const exact = plain.length === m[0].length;
    let cursor = 0;
    for (const tok of toks) {
      const at = exact ? plain.indexOf(tok.raw, cursor) : -1;
      if (at >= 0) {
        cursor = at + tok.raw.length;
        out.push({ ...tok, start: m.index + at, end: m.index + cursor, seg });
      } else {
        out.push({ ...tok, start: m.index, end: last, seg });
      }
    }
  }
  return out;
}

/** Accept either a Token or a bare string. */
function asToken(t) {
  if (t == null) return null;
  return typeof t === 'string' ? makeToken(t) : t;
}

// ---------------------------------------------------------------------------
// Word tables
// ---------------------------------------------------------------------------

const EN_ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_EXTRA = { fourty: 40, ninty: 90, nought: 0 };

/** Canonical Hindi number words in Devanagari, index = value. Used for speech. */
export const HINDI_WORDS = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चौवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

/** Other Devanagari spellings a recogniser produces. */
const HINDI_DEVANAGARI_VARIANTS = {
  6: ['छः', 'छे', 'छ'], 28: ['अठाईस'], 29: ['उन्तीस'], 34: ['चौतीस'], 39: ['उन्तालीस'],
  44: ['चवालीस', 'चौआलीस'], 46: ['छियालिस'], 49: ['उन्चास'], 58: ['अठावन'], 64: ['चौसठ'],
  79: ['उनासी', 'उन्नासी'], 88: ['अठासी'], 98: ['अठानवे'], 99: ['निन्नानवे', 'निन्यानबे'],
};

/** Hindi number words in Latin letters, index = value, with spelling variants. */
const HINDI_LATIN = [
  ['shunya', 'shoonya', 'sunya'],
  ['ek'],
  ['do', 'doh'],
  ['teen', 'tin', 'tiin'],
  ['char', 'chaar'],
  ['paanch', 'panch', 'paach', 'pach'],
  ['chhe', 'chhah', 'chah', 'che', 'chhey', 'chheh'],
  ['saat'],
  ['aath', 'ath'],
  ['nau', 'nao', 'nou'],
  ['das', 'dus', 'dass'],
  ['gyarah', 'gyara', 'gyaarah', 'igyarah', 'gyarha'],
  ['barah', 'baarah', 'bara', 'baara', 'barha'],
  ['terah', 'tera', 'tehra'],
  ['chaudah', 'chauda', 'chaudha', 'choudah', 'chodah'],
  ['pandrah', 'pandra', 'pandhra', 'pandhrah', 'pondrah'],
  ['solah', 'sola', 'solha'],
  ['satrah', 'satra', 'sattrah', 'sattra', 'satrha'],
  ['atharah', 'athara', 'attharah', 'atthara', 'athrah', 'athaarah'],
  ['unnis', 'unees', 'unnees', 'unis'],
  ['bees', 'bis'],
  ['ikkis', 'ikkees', 'ikis', 'ekkis', 'ikees'],
  ['bais', 'baees', 'baais', 'bayees', 'bayis'],
  ['teis', 'teyis', 'teyees', 'tais', 'teees'],
  ['chaubis', 'chaubees', 'chobis', 'chaubbis', 'chowbis', 'choubis'],
  ['pachchis', 'pachis', 'pachees', 'pacchis', 'pachhis', 'pachchees'],
  ['chhabbis', 'chabbis', 'chhabees', 'chhabbees', 'chabees'],
  ['sattais', 'sattaees', 'sattayis', 'satais', 'sataees'],
  ['atthais', 'athais', 'attais', 'atthaees', 'athaees', 'aththais', 'athaais'],
  ['untees', 'unatis', 'untis', 'unattis', 'unatees', 'unthis'],
  ['tees', 'tis', 'tiis'],
  ['ikattis', 'iktees', 'ikatis', 'ikattees', 'ekattis', 'iktis'],
  ['battis', 'battees', 'batis', 'batees'],
  ['taintis', 'tentees', 'tetis', 'taintees', 'tetees', 'taitees', 'taitis', 'tentis'],
  ['chauntis', 'chautis', 'chontis', 'chotis', 'chountees', 'chautees', 'chauntees'],
  ['paintis', 'paitees', 'paintees', 'pentis', 'paitis', 'pentees'],
  ['chhattis', 'chattis', 'chhattees', 'chattees', 'chhatis'],
  ['saintis', 'saitees', 'saintees', 'sentis', 'saitis', 'sentees'],
  ['adtis', 'artees', 'adtees', 'artis', 'arthis', 'ardtis', 'adhtis'],
  ['untalis', 'untaalis', 'unchalis', 'untalees', 'unchaalis', 'untaalees'],
  ['chalis', 'chaalis', 'chalees', 'chaalees'],
  ['iktalis', 'iktaalis', 'ektalis', 'iktalees'],
  ['bayalis', 'byalis', 'beyalis', 'bayaalis', 'bayalees', 'biyalis'],
  ['taintalis', 'tetalis', 'taitalis', 'taintaalis', 'tentalis'],
  ['chauvalis', 'chavalis', 'chauwalis', 'chaualis', 'chawalis', 'chaunvalis'],
  ['paintalis', 'pentalis', 'paitalis', 'paintaalis'],
  ['chhiyalis', 'chiyalis', 'chhiyalees', 'chhialis', 'chialis'],
  ['saintalis', 'sentalis', 'saitalis', 'saintaalis'],
  ['adtalis', 'artalis', 'adtaalis', 'artaalis'],
  ['unchas', 'unanchas', 'unchaas'],
  ['pachas', 'pachaas'],
  ['ikyavan', 'ikyawan', 'ekyavan', 'ikkyavan'],
  ['bavan', 'baawan', 'bawan', 'baavan'],
  ['tirpan', 'tirepan', 'tirapan'],
  ['chauvan', 'chauwan', 'chowan'],
  ['pachpan', 'pachapan'],
  ['chhappan', 'chappan'],
  ['sattavan', 'sattawan'],
  ['athavan', 'atthavan', 'athawan', 'atthawan'],
  ['unsath', 'unsaath'],
  ['saath', 'sath'],
  ['iksath', 'iksaath', 'eksath'],
  ['basath', 'baasath'],
  ['tirsath', 'tiresath'],
  ['chausath', 'chaunsath', 'chausaath'],
  ['painsath', 'painsaath', 'pensath'],
  ['chhiyasath', 'chhiyaasath', 'chiyasath'],
  ['sadsath', 'sarsath', 'sarsaath'],
  ['adsath', 'arsath', 'adsaath'],
  ['unhattar', 'unhatar'],
  ['sattar', 'satar'],
  ['ikhattar', 'ekhattar'],
  ['bahattar', 'bahatar'],
  ['tihattar', 'tihatar'],
  ['chauhattar', 'chauhatar'],
  ['pachhattar', 'pachattar'],
  ['chhihattar', 'chhiyattar'],
  ['sathattar', 'satattar'],
  ['athattar', 'atthattar'],
  ['unasi', 'unaasi', 'unyasi'],
  ['assi', 'asi'],
  ['ikyasi', 'ikkyasi'],
  ['bayasi', 'beyasi'],
  ['tirasi', 'tiraasi'],
  ['chaurasi', 'chauraasi'],
  ['pachasi', 'pachaasi'],
  ['chhiyasi', 'chiyasi'],
  ['sattasi', 'sataasi'],
  ['attasi', 'athasi', 'athaasi'],
  ['navasi', 'nawasi'],
  ['nabbe', 'navve', 'nabe'],
  ['ikyanve', 'ikyaanave', 'ekyanve'],
  ['baanve', 'banve'],
  ['tiranve', 'tiraanave'],
  ['chauranve', 'chauraanave'],
  ['pachanve', 'pachaanave'],
  ['chhiyanve', 'chhiyaanave'],
  ['sattanve', 'sattaanave'],
  ['atthanve', 'athaanave', 'athanve'],
  ['ninyanve', 'ninyaanave', 'ninanve'],
];

function keyOf(word) {
  return makeToken(word).key;
}

function tableOf(entries) {
  const map = new Map();
  for (const [words, value] of entries) for (const w of words) map.set(keyOf(w), value);
  return map;
}

const HINDI = tableOf([
  ...HINDI_LATIN.map((words, value) => [words, value]),
  ...HINDI_WORDS.map((word, value) => [[word], value]),
  ...Object.entries(HINDI_DEVANAGARI_VARIANTS).map(([value, words]) => [words, Number(value)]),
]);

const ENGLISH = new Map([
  ...EN_ONES.map((w, i) => [w, i]),
  ...EN_TENS.map((w, i) => [w, i * 10]).filter(([w]) => w),
  ...Object.entries(EN_EXTRA),
]);

/** Values that stand alone: dedh = 1.5, dhai = 2.5, aadha = 0.5 and so on. */
const SPECIAL = tableOf([
  [['dedh', 'derh', 'dedhh', 'deddh', 'डेढ़', 'डेढ'], 1.5],
  [['dhai', 'dhaai', 'adhai', 'adhaai', 'arhai', 'ढाई', 'अढ़ाई', 'अढाई'], 2.5],
  [['half', 'aadha', 'adha', 'addha', 'aadhaa', 'आधा', 'आधे'], 0.5],
  [['quarter', 'pav', 'paav', 'pao', 'पाव'], 0.25],
  [['paun', 'पौन'], 0.75],
]);

/** Words placed before a whole number: saadhe 17 = 17.5, paune 15 = 14.75. */
const PREFIX = tableOf([
  [['saadhe', 'sadhe', 'sade', 'saade', 'sarhe', 'sadhey', 'saadhey', 'साढ़े', 'साढे', 'साड़े'], 0.5],
  [['sava', 'sawa', 'savaa', 'sawaa', 'सवा'], 0.25],
  [['paune', 'pone', 'pauney', 'paunay', 'पौने'], -0.25],
]);

const HALF = new Set(['half', 'aadha', 'adha', 'addha', 'aadhaa', 'आधा', 'आधे'].map(keyOf));
const QUARTER = new Set(['quarter', 'quarters', 'chauthai', 'चौथाई'].map(keyOf));
const AND = new Set(['and', 'aur', 'or', 'और', 'n'].map(keyOf));
const ARTICLE = new Set(['a', 'an'].map(keyOf));
const POINT = new Set(['point', 'dot', 'decimal', 'dashamlav', 'dashamalav', 'पॉइंट', 'प्वाइंट', 'दशमलव'].map(keyOf));
const HUNDRED = new Set(['hundred', 'sau', 'सौ'].map(keyOf));
const PHONE_ZERO = new Set(['oh', 'o'].map(keyOf));

// ---------------------------------------------------------------------------
// Reading numbers
// ---------------------------------------------------------------------------

const round = (v) => Math.round(v * 1000) / 1000;

function wordValue(tok) {
  if (!tok) return null;
  if (ENGLISH.has(tok.norm)) return ENGLISH.get(tok.norm);
  if (HINDI.has(tok.key)) return HINDI.get(tok.key);
  return null;
}

/** A whole number 0-999 from words or digits, without fractions. */
function readWhole(toks, i) {
  const tok = toks[i];
  if (!tok) return null;
  let value;
  let next = i + 1;
  if (/^\d+$/.test(tok.norm)) {
    value = Number(tok.norm);
  } else {
    value = wordValue(tok);
    if (value == null) return null;
    // "forty five": a tens word followed by a unit word
    const unit = toks[next] && ENGLISH.get(toks[next].norm);
    if (value >= 20 && value % 10 === 0 && ENGLISH.has(tok.norm) && unit >= 1 && unit <= 9) {
      value += unit;
      next += 1;
    }
  }
  if (value >= 1 && value <= 9 && toks[next] && HUNDRED.has(toks[next].key)) {
    value *= 100;
    next += 1;
    let k = next;
    if (toks[k] && AND.has(toks[k].key)) k += 1;
    const rest = readWhole(toks, k);
    if (rest && rest.value < 100) {
      value += rest.value;
      next = rest.next;
    }
  }
  return { value, next };
}

/** The bare number at i: digits, a fraction like 1/2, a special word or a whole number. */
function readBase(toks, i) {
  const tok = toks[i];
  if (!tok) return null;
  if (/^\d+\.\d+$/.test(tok.norm)) return { value: Number(tok.norm), next: i + 1 };
  const frac = tok.norm.match(/^(\d+)\/(\d+)$/);
  if (frac && Number(frac[2]) > 0) return { value: Number(frac[1]) / Number(frac[2]), next: i + 1 };
  if (ARTICLE.has(tok.key) && toks[i + 1] && SPECIAL.has(toks[i + 1].key)) {
    return { value: SPECIAL.get(toks[i + 1].key), next: i + 2 };
  }
  if (SPECIAL.has(tok.key)) return { value: SPECIAL.get(tok.key), next: i + 1 };
  return readWhole(toks, i);
}

/** Digits after "point": "point 5", "point two five". */
function readDecimals(toks, i) {
  const first = toks[i];
  if (!first) return null;
  if (/^\d+$/.test(first.norm)) return { digits: first.norm, next: i + 1 };
  let digits = '';
  let k = i;
  while (k < toks.length && digits.length < 3) {
    const d = digitValue(toks[k]);
    if (d == null) break;
    digits += d;
    k += 1;
  }
  return digits ? { digits, next: k } : null;
}

/** Fraction spoken after a whole number. Returns the amount to add, or null. */
function readSuffix(toks, i) {
  let k = i;
  const hasAnd = toks[k] && AND.has(toks[k].key);
  if (hasAnd) k += 1;
  if (toks[k] && ARTICLE.has(toks[k].key)) k += 1;
  const tok = toks[k];
  if (!tok) return null;
  if (HALF.has(tok.key)) return { add: 0.5, next: k + 1 };
  // "nine and one half"
  if (hasAnd && (wordValue(tok) === 1 || tok.norm === '1') && toks[k + 1] && HALF.has(toks[k + 1].key)) return { add: 0.5, next: k + 2 };
  if (QUARTER.has(tok.key)) return { add: 0.25, next: k + 1 };
  const frac = tok.norm.match(/^(\d+)\/(\d+)$/);
  if (frac && Number(frac[1]) < Number(frac[2])) {
    return { add: Number(frac[1]) / Number(frac[2]), next: k + 1 };
  }
  // "three quarters", "1 quarter"
  const count = wordValue(tok) ?? (/^\d$/.test(tok.norm) ? Number(tok.norm) : null);
  if (count >= 1 && count <= 3 && toks[k + 1] && QUARTER.has(toks[k + 1].key)) {
    return { add: count / 4, next: k + 2 };
  }
  if (!hasAnd && POINT.has(tok.key)) {
    const dec = readDecimals(toks, k + 1);
    if (dec) return { add: Number(`0.${dec.digits}`), next: dec.next };
  }
  return null;
}

/**
 * Read one spoken number starting at tokens[start].
 * Handles "40", "40.5", "forty", "forty and a half", "saadhe chaalis",
 * "साढ़े चालीस", "sava ikkis", "paune pandrah", "dedh", "dhai",
 * "36 point 5", "36 aadha", "17 1/2", "three quarters", "३६".
 * @param {Array<Token|string>} tokens
 * @param {number} [start=0]
 * @returns {{ value: number, next: number } | null}
 */
export function parseNumber(tokens, start = 0) {
  if (!tokens?.[start]) return null;
  // A spoken number is never longer than a dozen words, so only that much
  // is read; this keeps a long running transcript cheap to re-read.
  const found = readNumber(tokens.slice(start, start + NUMBER_WINDOW).map(asToken));
  return found && { value: found.value, next: found.next + start };
}

const NUMBER_WINDOW = 16;

/**
 * Whether the number read at tokens[i] (ending at `next`) is the single word "one"
 * ("ek", "एक"). In talk that word is mostly not a number: "the blue one", "this one
 * is fine". Readers take it as a number only where one is expected.
 */
export function isLoneOne(tokens, i, next) {
  const tok = asToken(tokens?.[i]);
  return Boolean(tok) && next === i + 1 && !/\d/.test(tok.norm) && wordValue(tok) === 1;
}

function readNumber(toks) {
  const start = 0;
  const tok = toks[start];
  if (!tok) return null;

  if (PREFIX.has(tok.key)) {
    // "saadhe teen sau" is 3.5 hundred = 350 (not 300 and a half); "sava do sau" 225, "paune do sau" 175.
    const lead = toks[start + 1];
    const one = lead && (/^\d$/.test(lead.norm) ? Number(lead.norm) : wordValue(lead));
    if (one >= 1 && one <= 9 && toks[start + 2] && HUNDRED.has(toks[start + 2].key)) {
      return { value: round((one + PREFIX.get(tok.key)) * 100), next: start + 3 };
    }
    const whole = readWhole(toks, start + 1);
    if (!whole || whole.value < 1) return null;
    return { value: round(whole.value + PREFIX.get(tok.key)), next: whole.next };
  }

  const base = readBase(toks, start);
  if (!base) return null;

  // "three quarters" on its own
  const nextTok = toks[base.next];
  if (base.value >= 1 && base.value <= 3 && Number.isInteger(base.value) && nextTok && QUARTER.has(nextTok.key)) {
    return { value: base.value / 4, next: base.next + 1 };
  }
  if (Number.isInteger(base.value)) {
    const suffix = readSuffix(toks, base.next);
    if (suffix) return { value: round(base.value + suffix.add), next: suffix.next };
  }
  return { value: round(base.value), next: base.next };
}

/**
 * Value of a single spoken digit (0-9) for reading phone numbers, else null.
 * Accepts "7", "seven", "saat", "सात", and "oh" for zero.
 * @param {Token|string} token
 * @returns {number|null}
 */
export function digitValue(token) {
  const tok = asToken(token);
  if (!tok) return null;
  if (/^\d$/.test(tok.norm)) return Number(tok.norm);
  if (PHONE_ZERO.has(tok.key)) return 0;
  const v = wordValue(tok);
  return v != null && v <= 9 ? v : null;
}

/** Words that multiply the number before them in an amount of money. */
const SCALES = new Map([
  ...['hundred', 'hundreds', 'sau', 'सौ'].map((w) => [makeToken(w).key, 100]),
  ...['thousand', 'thousands', 'hazaar', 'hazar', 'hajar', 'hajaar', 'हज़ार', 'हजार'].map((w) => [makeToken(w).key, 1000]),
  ...['lakh', 'lakhs', 'lac', 'lacs', 'laakh', 'लाख'].map((w) => [makeToken(w).key, 100000]),
]);

/**
 * Read an amount of money: "700", "1300", "saat sau", "ek hazaar teen sau",
 * "one thousand three hundred", "dedh hazaar", "barah sau", "1 lakh".
 * Each part must be smaller than the scale before it, so "price 700 40"
 * stops after 700.
 * @param {Array<Token|string>} tokens
 * @param {number} [start=0]
 * @returns {{ value: number, next: number } | null}
 */
export function parseAmount(tokens, start = 0) {
  const toks = tokens;
  let k = start;
  let total = 0;
  let lastScale = Infinity;
  let any = false;
  for (;;) {
    const num = parseNumber(toks, k);
    if (!num) break;
    const scale = toks[num.next] ? SCALES.get(asToken(toks[num.next]).key) : undefined;
    if (scale && scale < lastScale && num.value * scale < lastScale) {
      total += num.value * scale;
      lastScale = scale;
      k = num.next + 1;
      any = true;
      continue;
    }
    if (num.value < lastScale) {
      total += num.value;
      k = num.next;
      any = true;
    }
    break;
  }
  return any ? { value: round(total), next: k } : null;
}

/**
 * True when the token can start a number.
 * @param {Token|string} token
 */
export function isNumberWord(token) {
  return parseNumber([token], 0) != null || PREFIX.has(asToken(token).key);
}

// ---------------------------------------------------------------------------
// Numbers back to words, for read-back
// ---------------------------------------------------------------------------

function englishWhole(n) {
  if (n < 20) return EN_ONES[n];
  if (n < 100) return EN_TENS[Math.floor(n / 10)] + (n % 10 ? `-${EN_ONES[n % 10]}` : '');
  return String(n);
}

function splitValue(value) {
  const whole = Math.floor(value + 1e-9);
  const frac = round(value - whole);
  return { whole, frac };
}

function decimalDigits(frac) {
  return String(frac).replace(/^0\./, '').split('');
}

/**
 * Speak a measurement as words: 17.5 -> "seventeen and a half" (en) or
 * "साढ़े सत्रह" (hi). Values of 100 and above stay as digits.
 * @param {number} value
 * @param {'en'|'hi'} [lang='en']
 * @returns {string}
 */
export function numberToWords(value, lang = 'en') {
  if (!Number.isFinite(value)) return String(value);
  const negative = value < 0;
  const { whole, frac } = splitValue(Math.abs(value));
  const text = lang === 'hi' ? hindiWords(whole, frac) : englishWords(whole, frac);
  return negative ? `${lang === 'hi' ? 'माइनस' : 'minus'} ${text}` : text;
}

function englishWords(whole, frac) {
  const w = englishWhole(whole);
  if (frac === 0) return w;
  if (frac === 0.5) return whole ? `${w} and a half` : 'half';
  if (frac === 0.25) return whole ? `${w} and a quarter` : 'a quarter';
  if (frac === 0.75) return whole ? `${w} and three quarters` : 'three quarters';
  return `${w} point ${decimalDigits(frac).map((d) => EN_ONES[Number(d)]).join(' ')}`;
}

function hindiWhole(n) {
  return n < 100 ? HINDI_WORDS[n] : String(n);
}

function hindiWords(whole, frac) {
  if (frac === 0) return hindiWhole(whole);
  if (frac === 0.5) {
    if (whole === 0) return 'आधा';
    if (whole === 1) return 'डेढ़';
    if (whole === 2) return 'ढाई';
    return `साढ़े ${hindiWhole(whole)}`;
  }
  if (frac === 0.25) return whole === 0 ? 'पाव' : `सवा ${hindiWhole(whole)}`;
  if (frac === 0.75) return whole === 0 ? 'पौन' : `पौने ${hindiWhole(whole + 1)}`;
  return `${hindiWhole(whole)} दशमलव ${decimalDigits(frac).map((d) => HINDI_WORDS[Number(d)]).join(' ')}`;
}

/**
 * Short written form for a receipt: 17.5 -> "17½", 14.75 -> "14¾".
 * @param {number} value
 * @returns {string}
 */
export function formatValue(value) {
  if (!Number.isFinite(value)) return String(value);
  const { whole, frac } = splitValue(Math.abs(value));
  const sign = value < 0 ? '-' : '';
  const glyph = { 0.5: '½', 0.25: '¼', 0.75: '¾' }[frac];
  if (frac === 0) return `${sign}${whole}`;
  if (glyph) return `${sign}${whole || ''}${glyph}`;
  return String(round(value));
}
