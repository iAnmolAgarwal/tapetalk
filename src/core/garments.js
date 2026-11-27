/**
 * Garment templates and measurement fields.
 *
 * Each field lists the words a tailor might say for it (English, Hindi in
 * Latin letters, Hindi in Devanagari, and English words a Hindi recogniser
 * writes in Devanagari) and a sane range in inches used for warnings.
 */

function field(id, en, hi, range, synonyms) {
  return Object.freeze({ id, label: Object.freeze({ en, hi }), synonyms: Object.freeze(synonyms), range: Object.freeze(range) });
}

/** Measurement fields keyed by id. Ranges are [minInches, maxInches]. */
export const FIELDS = Object.freeze({
  chest: field('chest', 'Chest', 'छाती', [20, 60], [
    'chest', 'chests', 'chhati', 'chati', 'chaati', 'chhaati', 'chhatee', 'seena', 'sina',
    'छाती', 'छाति', 'सीना', 'चेस्ट',
  ]),
  waist: field('waist', 'Waist', 'कमर', [18, 60], [
    'waist', 'waste', 'kamar', 'kamer', 'kamr', 'कमर', 'वेस्ट', 'वेस्ट साइज',
  ]),
  hip: field('hip', 'Hip', 'सीट', [24, 64], [
    'hip', 'hips', 'seat', 'seet', 'kulha', 'kulhe', 'सीट', 'हिप', 'हिप्स', 'कूल्हा', 'कूल्हे',
  ]),
  shoulder: field('shoulder', 'Shoulder', 'कंधा', [10, 24], [
    'shoulder', 'shoulders', 'sholder', 'kandha', 'kanda', 'kandhaa', 'kandhe',
    'कंधा', 'कंधे', 'कन्धा', 'शोल्डर',
  ]),
  sleeve: field('sleeve', 'Sleeve', 'बाजू', [4, 36], [
    'sleeve', 'sleeves', 'baju', 'baaju', 'bazu', 'baazu', 'bajoo', 'aasteen', 'asteen', 'aastin', 'astin',
    'बाजू', 'बाज़ू', 'आस्तीन', 'स्लीव', 'स्लीव्स',
  ]),
  length: field('length', 'Length', 'लंबाई', [8, 60], [
    'length', 'lenth', 'lambai', 'lambaai', 'lambaee', 'lambayi', 'लंबाई', 'लम्बाई', 'लेंथ', 'लैंथ',
  ]),
  neck: field('neck', 'Neck', 'गला', [10, 24], [
    'neck', 'collar', 'kollar', 'gala', 'galaa', 'gale', 'gardan', 'गला', 'गले', 'कॉलर', 'कालर', 'नेक', 'गर्दन',
  ]),
  bicep: field('bicep', 'Bicep', 'डोला', [7, 24], [
    'bicep', 'biceps', 'baisep', 'dola', 'बाइसेप', 'बाइसेप्स', 'डोला',
  ]),
  cuff: field('cuff', 'Cuff', 'कफ़', [5, 16], ['cuff', 'cuffs', 'kaf', 'कफ', 'कफ़']),
  thigh: field('thigh', 'Thigh', 'जांघ', [12, 40], [
    'thigh', 'thighs', 'jaangh', 'jangh', 'jaang', 'जांघ', 'जाँघ', 'थाई',
  ]),
  knee: field('knee', 'Knee', 'घुटना', [10, 30], [
    'knee', 'knees', 'ghutna', 'ghutne', 'ghutno', 'घुटना', 'घुटने', 'नी',
  ]),
  bottom: field('bottom', 'Bottom', 'मोहरी', [5, 30], [
    'bottom', 'bottoms', 'mohri', 'mohari', 'mori', 'muhri', 'paicha', 'paincha',
    'मोहरी', 'मोरी', 'बॉटम', 'पायचा', 'पांयचा',
  ]),
  inseam: field('inseam', 'Inseam', 'अंदर की लंबाई', [18, 40], [
    'inseam', 'inside length', 'inner length', 'inside leg', 'andar ki lambai', 'इनसीम', 'अंदर की लंबाई',
  ]),
  rise: field('rise', 'Rise', 'राइज़', [6, 18], ['rise', 'front rise', 'राइज़', 'राइज']),
  armhole: field('armhole', 'Armhole', 'मुड्ढा', [10, 28], [
    'armhole', 'armholes', 'arm hole', 'armhol', 'muddha', 'mudda', 'mudha', 'मुड्ढा', 'मुढ्ढा', 'आर्महोल',
  ]),
  bust: field('bust', 'Bust', 'छाती', [24, 56], ['bust', 'बस्ट']),
  underbust: field('underbust', 'Under bust', 'छाती के नीचे', [20, 50], [
    'underbust', 'under bust', 'below bust', 'lower chest', 'neeche chhati', 'अंडरबस्ट', 'नीचे छाती',
  ]),
  frontNeckDepth: field('frontNeckDepth', 'Front neck depth', 'आगे का गला', [2, 14], [
    'front neck', 'front neck depth', 'front gala', 'front depth', 'aage gala', 'aage ka gala', 'aagey gala',
    'agla gala', 'आगे गला', 'आगे का गला', 'फ्रंट नेक',
  ]),
  backNeckDepth: field('backNeckDepth', 'Back neck depth', 'पीछे का गला', [2, 16], [
    'back neck', 'back neck depth', 'back gala', 'back depth', 'peeche gala', 'peechhe gala', 'pichhe gala',
    'piche gala', 'peeche ka gala', 'pichhe ka gala', 'पीछे गला', 'पीछे का गला', 'बैक नेक',
  ]),
});

function garment(id, en, hi, synonyms, fields, extras) {
  return Object.freeze({
    id,
    label: Object.freeze({ en, hi }),
    synonyms: Object.freeze(synonyms),
    fields: Object.freeze(fields),
    extras: Object.freeze(extras),
  });
}

/**
 * Garment templates keyed by id.
 * `fields` are the standard rows of the paper card, in order: they are the
 * ones reported missing and the ones a bare number fills.
 * `extras` are optional rows commonly added for this garment. Any known field
 * spoken by name is stored on any garment; extras only decide the display
 * order and which values survive a change of garment.
 */
export const GARMENTS = Object.freeze({
  shirt: garment('shirt', 'Shirt', 'शर्ट', ['shirt', 'shirts', 'shart', 'शर्ट', 'शर्ट्स'],
    ['chest', 'waist', 'shoulder', 'sleeve', 'length', 'neck'],
    ['hip', 'cuff', 'bicep', 'armhole']),
  kurta: garment('kurta', 'Kurta', 'कुर्ता', ['kurta', 'kurtaa', 'kurtha', 'kurti', 'kurtee', 'कुर्ता', 'कुरता', 'कुर्ती'],
    ['chest', 'waist', 'shoulder', 'sleeve', 'length', 'neck'],
    ['hip', 'armhole', 'cuff', 'bicep']),
  pant: garment('pant', 'Pant', 'पैंट', ['pant', 'pants', 'trouser', 'trousers', 'patloon', 'patlun', 'पैंट', 'पेंट', 'पैंट्स', 'पतलून', 'ट्राउज़र'],
    ['waist', 'hip', 'length', 'thigh', 'knee', 'bottom', 'inseam', 'rise'],
    []),
  blouse: garment('blouse', 'Blouse', 'ब्लाउज़', ['blouse', 'blouz', 'blause', 'ब्लाउज', 'ब्लाउज़'],
    ['bust', 'underbust', 'waist', 'shoulder', 'armhole', 'sleeve', 'bicep', 'length', 'frontNeckDepth', 'backNeckDepth'],
    []),
  salwar: garment('salwar', 'Salwar', 'सलवार', ['salwar', 'salvar', 'shalwar', 'salwaar', 'सलवार', 'शलवार'],
    ['waist', 'hip', 'length', 'thigh', 'knee', 'bottom'],
    ['inseam', 'rise']),
  kameez: garment('kameez', 'Kameez', 'कमीज़', ['kameez', 'kamiz', 'kamij', 'kamees', 'qameez', 'कमीज', 'कमीज़', 'कमीस'],
    ['chest', 'waist', 'hip', 'shoulder', 'sleeve', 'length', 'armhole', 'frontNeckDepth', 'backNeckDepth'],
    ['neck', 'bicep', 'cuff']),
});

/**
 * Standard rows then optional rows of a garment, in display order.
 * @param {string|null} garmentId
 * @returns {string[]}
 */
export function cardRows(garmentId) {
  const g = GARMENTS[garmentId];
  return g ? [...g.fields, ...g.extras] : [];
}

/** Fields a tailor calls by the other's name depending on the garment. */
const FIELD_ALIASES = { chest: 'bust', bust: 'chest' };

/**
 * The field id to use for a spoken field on a given garment: "chest" on a
 * blouse card means bust, "bust" on a kameez card means chest.
 * @param {string} fieldId
 * @param {string|null} garmentId
 * @returns {string}
 */
export function resolveField(fieldId, garmentId) {
  const g = GARMENTS[garmentId];
  if (!g || g.fields.includes(fieldId)) return fieldId;
  const alias = FIELD_ALIASES[fieldId];
  return alias && g.fields.includes(alias) ? alias : fieldId;
}

/**
 * Sane range for a field in the card's unit.
 * @param {string} fieldId
 * @param {'in'|'cm'} [unit='in']
 * @returns {[number, number] | null}
 */
export function fieldRange(fieldId, unit = 'in') {
  const f = FIELDS[fieldId];
  if (!f) return null;
  const k = unit === 'cm' ? 2.54 : 1;
  return [Math.round(f.range[0] * k * 10) / 10, Math.round(f.range[1] * k * 10) / 10];
}
