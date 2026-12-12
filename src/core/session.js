/**
 * The running transcript of one card.
 *
 * The screen keeps everything heard for the current card as one text and
 * calls replay() on every change, final or not. The card is rebuilt from
 * scratch each time, so:
 *  - a pause never splits a measurement ("inseam" ... "16" is inseam 16),
 *  - when the recogniser rewrites earlier words, the card follows,
 *  - a later statement wins over an earlier one ("inseam is 16 ... inseam is 8").
 *
 * A line break in the transcript marks a pause. Pauses do not change how
 * words are read, with one exception kept from single utterances: a name
 * followed by a phone number with no keyword ("Ramesh 98765 43210") is only
 * taken when it is the whole stretch of speech between two pauses.
 */

import { tokenizeWithOffsets } from './numbers.js';
import { parseTokens } from './parse.js';
import { emptyCard, applyActions } from './card.js';

/** Commands the screen acts on. The rest (repeat, undo, clear) are already applied to the card by replay(). */
export const SCREEN_COMMANDS = Object.freeze(['save', 'send', 'readback', 'new', 'balance', 'done']);

const UNDO = Object.freeze({ type: 'command', name: 'undo' });
const HISTORY_LIMIT = 50;

/** Every filled value on a card, keyed by its path: 'measurements.chest', 'customer.phone', 'notes.0'. */
function valuesOf(card) {
  const out = new Map();
  if (card.customer.phone) out.set('customer.phone', card.customer.phone);
  if (card.customer.name) out.set('customer.name', card.customer.name);
  if (card.garment) out.set('garment', card.garment);
  if (card.unit !== 'in') out.set('unit', card.unit);
  if (card.deliveryDate) out.set('deliveryDate', card.deliveryDate);
  for (const [f, v] of Object.entries(card.measurements)) out.set(`measurements.${f}`, v);
  card.notes.forEach((n, i) => out.set(`notes.${i}`, n));
  // A visit of several garments (or with a price or quantity) also lists every item, so a
  // value keeps its words while another tab is active: 'items.0.chest', 'items.1.price'.
  (card.items ?? []).forEach((it, i) => {
    out.set(`items.${i}.garment`, it.garment);
    if (it.qty !== 1) out.set(`items.${i}.qty`, it.qty);
    if (it.price != null) out.set(`items.${i}.price`, it.price);
    for (const [f, v] of Object.entries(it.measurements ?? {})) out.set(`items.${i}.${f}`, v);
  });
  if (card.advance != null) out.set('advance', card.advance);
  return out;
}

const NOT_FIELDS = new Set(['garment', 'qty', 'price']);

/** The measurement field a value path names, or null: 'measurements.chest' and 'items.1.chest' are chest. */
function fieldOfPath(path) {
  const m = /^(?:measurements|items\.\d+)\.(\w+)$/.exec(path);
  return m && !NOT_FIELDS.has(m[1]) ? m[1] : null;
}

/**
 * Which words gave each value its current state. A fresh value points at the
 * words that set it; a value that was changed relative to itself ("waist one
 * inch loose", a switch to cm) keeps its earlier words and adds the new ones.
 */
function nextSpans(spans, before, after, actions, range) {
  const out = { ...spans };
  const was = valuesOf(before);
  const now = valuesOf(after);
  const setFields = new Set(actions.filter((a) => a.type === 'set').map((a) => a.field));
  const adjusted = new Set(actions.filter((a) => a.type === 'adjust').map((a) => a.field));
  const unitChange = actions.some((a) => a.type === 'unit');
  for (const path of new Set([...was.keys(), ...now.keys()])) {
    if (was.get(path) === now.get(path)) continue;
    if (!now.has(path)) {
      delete out[path];
      continue;
    }
    const field = fieldOfPath(path);
    const relative = field && was.has(path) && !setFields.has(field) && (adjusted.has(field) || unitChange);
    out[path] = relative && out[path] ? [...out[path], range] : [range];
  }
  return out;
}

function lastOf(list) {
  return list.length ? list[list.length - 1] : undefined;
}

/** Tap edits as [{ at, actions }], sorted by position, bad entries dropped. */
function normaliseEdits(edits) {
  return (Array.isArray(edits) ? edits : [])
    .filter((e) => e && Number.isFinite(e.at) && Array.isArray(e.actions) && e.actions.length)
    .map((e, order) => ({ at: Math.max(0, e.at), actions: e.actions, order }))
    .sort((a, b) => a.at - b.at || a.order - b.order);
}

/**
 * Rebuild the card from the whole transcript heard so far.
 *
 * @param {string|string[]} transcript all text heard for this card. A string
 *   with a line break at each pause, or a list of stretches of speech (joined
 *   with line breaks). May end with the recogniser's tentative words.
 * @param {object} [opts]
 * @param {Date} [opts.now] today, for delivery dates
 * @param {object|null} [opts.previous] the customer's last order, for "same as last time"
 * @param {object|null} [opts.base] the card before any of this speech (a card
 *   opened from the register, or edited by tap before speaking)
 * @param {{ at:number, actions:object[] }[]} [opts.edits] tap edits made while
 *   this transcript was being spoken. `at` is the transcript length when the
 *   tap happened: speech before that point is applied first, then the tap,
 *   then later speech. So re-reading older words never undoes a tap, and
 *   newer speech about the same field wins over it.
 * @returns {{
 *   text: string,
 *   card: object,
 *   commands: { name:string, start:number, end:number, screen:boolean, card:object }[],
 *   leftover: { text:string, start:number, end:number }[],
 *   spans: Object<string, { start:number, end:number, tap?:boolean }[]>,
 *   statements: { start:number, end:number, actions:object[] }[],
 *   cardStart: number,
 * }}
 *   `commands` lists every command in the text with its character range, and
 *   the card as it stood when it was said (for 'new', the card it closed).
 *   `spans` maps each value of the current card ('measurements.chest',
 *   'customer.phone', 'garment', 'deliveryDate', 'unit', 'notes.0') to the
 *   words that produced it. `statements` are all understood phrases, for
 *   underlining. `cardStart` is where the current card's speech begins: the
 *   end of the last "new customer", or 0.
 */
export function replay(transcript, { now = new Date(), previous = null, base = null, edits = [] } = {}) {
  const text = Array.isArray(transcript) ? transcript.map((s) => String(s ?? '')).join('\n') : String(transcript ?? '');
  const taps = normaliseEdits(edits);
  const start = applyActions(base ?? emptyCard(), []);

  // The reader needs to know what is already on the card for the bare-number rule.
  const filled = new Set(Object.keys(start.measurements));
  let garment = start.garment;
  const filledBy = {};
  for (const it of start.items ?? []) filledBy[it.garment] = Object.keys(it.measurements ?? {});
  for (const tap of taps) {
    for (const a of tap.actions) {
      if (a?.type === 'set') filled.add(a.field);
      if (a?.type === 'garment') garment ??= a.garment;
    }
  }
  const tokens = tokenizeWithOffsets(text);
  // A tap on another garment tab splits the reading: the words after it are read for the
  // garment then showing, with that garment's filled rows (not the one spoken about before).
  const cuts = [...new Set(taps.filter((tp) => tp.actions.some((a) => a?.type === 'garment' || a?.type === 'item')).map((tp) => tp.at))];
  const chunks = [{ from: 0, tokens: tokens.filter((tk) => !cuts.length || tk.start < cuts[0]) }];
  cuts.forEach((at, n) => {
    const to = cuts[n + 1] ?? Infinity;
    chunks.push({ from: at, tokens: tokens.filter((tk) => tk.start >= at && tk.start < to) });
  });
  const tappedSet = (from) => taps.filter((tp) => tp.at >= from).flatMap((tp) => tp.actions).filter((a) => a?.type === 'set').map((a) => a.field);

  let card = start;
  let spans = {};
  const stack = [];
  const commands = [];
  let cardStart = 0;

  const change = (batch, range) => {
    const next = applyActions(card, batch, { previous });
    if (lastOf(next.history) !== lastOf(card.history)) {
      stack.push(spans);
      if (stack.length > HISTORY_LIMIT) stack.shift();
      spans = nextSpans(spans, card, next, batch, range);
    }
    card = next;
  };
  const undo = () => {
    const next = applyActions(card, [UNDO], { previous });
    if (next.history.length < card.history.length) spans = stack.pop() ?? {};
    card = next;
  };
  const apply = (actions, range) => {
    let batch = [];
    for (const a of actions) {
      if (a?.type === 'command' && a.name === 'undo') {
        if (batch.length) change(batch, range);
        batch = [];
        undo();
      } else {
        batch.push(a);
      }
    }
    if (batch.length) change(batch, range);
  };

  let t = 0;
  const tapsUpTo = (pos) => {
    while (t < taps.length && taps[t].at <= pos) {
      apply(taps[t].actions, { start: taps[t].at, end: taps[t].at, tap: true });
      t += 1;
    }
  };
  const statements = [];
  const unread = [];
  chunks.forEach((chunk, n) => {
    let ctx = { now, garment, filled: [...filled], previous, filledBy };
    if (n > 0) {
      tapsUpTo(chunk.from);
      const by = {};
      for (const it of card.items ?? []) by[it.garment] = Object.keys(it.measurements ?? {});
      ctx = { now, garment: card.garment, filled: [...new Set([...Object.keys(card.measurements), ...tappedSet(chunk.from)])], previous, filledBy: by };
    }
    if (!chunk.tokens.length) return;
    const parsed = parseTokens(chunk.tokens, ctx);
    statements.push(...parsed.statements);
    unread.push(...parsed.unread);
    for (const st of parsed.statements) {
      tapsUpTo(st.start);
      const before = card;
      const range = { start: st.start, end: st.end };
      apply(st.actions, range);
      for (const a of st.actions) {
        if (a.type !== 'command') continue;
        commands.push({ name: a.name, ...range, screen: SCREEN_COMMANDS.includes(a.name), card: a.name === 'new' ? before : card });
        if (a.name === 'new') cardStart = st.end;
      }
    }
  });
  tapsUpTo(Infinity);

  return {
    text,
    card,
    commands,
    leftover: unread,
    spans,
    statements,
    cardStart,
  };
}

/**
 * The commands to act on now, each exactly once. Call after every replay
 * with the length of the committed (final) part of the transcript and the
 * value returned last time. A command is due once all its words are
 * committed; one that grows later ("read" then "read back") is not fired again.
 *
 * @param {{ name:string, start:number, end:number, screen:boolean }[]} commands from replay()
 * @param {{ committed:number, firedUpTo?:number }} state
 * @returns {{ fire: object[], firedUpTo: number }} `fire` holds only SCREEN_COMMANDS
 */
export function dueCommands(commands, { committed, firedUpTo = 0 }) {
  const due = (commands ?? []).filter((c) => c.start >= firedUpTo && c.end <= committed);
  const upTo = due.reduce((m, c) => Math.max(m, c.end), firedUpTo);
  return { fire: due.filter((c) => c.screen), firedUpTo: upTo };
}
