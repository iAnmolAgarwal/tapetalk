/**
 * Words a speech recogniser commonly writes instead of a clipped measurement
 * word. parse.js rewrites them only where a field word is expected, so the
 * same words in a note ("test the zip") are left alone.
 */

/**
 * Misheard field words, by the field they stand for. The rewrite happens only
 * when a number (or a misheard number, see NUMBER_CONFUSIONS) follows, because
 * words like "test", "west" and "button" are ordinary English otherwise.
 */
export const FIELD_MISHEARINGS = Object.freeze({
  chest: ['chess', 'jest', 'chested', 'test'],
  waist: ['waste', 'west', 'vest', 'based'],
  sleeve: ['sleep', 'sleeves', 'slave', 'leave'],
  neck: ['nick', 'next', 'neg', 'knack'],
  length: ['lent', 'link', 'lens', 'lenth'],
  shoulder: ['soldier', 'shoulders', 'solder'],
  hip: ['hit', 'heap', 'hips', 'ship'],
  thigh: ['tie', 'thy', 'high'],
  knee: ['need', 'nee', 'ni'],
  bottom: ['button'],
  inseam: ['in seam', 'insim', 'in seem'],
  cuff: ['cough', 'cup'],
});

/**
 * Words that cannot be rewritten right after a number: "chest 40 next 15"
 * keeps its meaning of "the next field is 15".
 */
export const NOT_AFTER_NUMBER = Object.freeze(new Set(['next']));

/** Number words a recogniser writes as a similar-sounding common word. */
export const NUMBER_CONFUSIONS = Object.freeze({
  for: 'four', fore: 'four', to: 'two', too: 'two', won: 'one', ate: 'eight', tree: 'three',
});

/** Lookup from the spoken form (one or two words) to the field word it stands for. */
export const MISHEARING_LOOKUP = new Map(
  Object.entries(FIELD_MISHEARINGS).flatMap(([word, list]) => list.map((alias) => [alias, word])),
);
