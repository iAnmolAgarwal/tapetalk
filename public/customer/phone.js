// A phone number as typed, pasted or heard, to the ten digits of an Indian mobile number.
// "+91 55500 12345", "91 5550012345", "055500-12345" and "55500 12345" all give
// "5550012345". A leading +91 always goes; a leading 91 or 0 goes only when more than ten
// digits were given (so a number that itself starts with 91 is kept). Pure.

/** @param {string} raw @returns {string} up to ten digits */
export function phoneDigits(raw) {
  const s = String(raw ?? '');
  let d = s.replace(/\D/g, '');
  if (/^\s*\+\s*9\D*1/.test(s)) d = d.slice(2);
  while (d.length > 10 && (d.startsWith('0') || d.startsWith('91'))) d = d.slice(d.startsWith('0') ? 1 : 2);
  return d.slice(0, 10);
}

/** The ten digits as the field shows them: "55500 12345". */
export const phoneShown = (d) => (d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d);
