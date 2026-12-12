/**
 * The running transcript of the current card, as the screen keeps it while
 * someone speaks: committed (final) stretches of speech plus the recogniser's
 * tentative tail. Pure helpers, shared by the page and the tests; replay() in
 * session.js turns the text into a card.
 */

import { dueCommands } from './session.js';

/** The whole text and where its committed part ends. A line break marks each pause. */
export function assemble(segments, tentative = '') {
  const committed = (segments ?? []).filter((s) => s && s.trim()).join('\n');
  const tail = String(tentative ?? '').trim();
  const text = tail ? (committed ? `${committed}\n${tail}` : tail) : committed;
  return { text, committedLength: committed.length };
}

/**
 * The commands to act on now. Same as dueCommands, except that it stops at
 * the first "new customer": what follows belongs to the next card and is
 * read again once that card has started.
 *
 * @returns {{ fire: object[], firedUpTo: number, newCard: object|null }}
 */
export function commandsToFire(commands, { committed, firedUpTo = 0 }) {
  const due = dueCommands(commands, { committed, firedUpTo });
  const at = due.fire.findIndex((c) => c.name === 'new');
  if (at < 0) return { ...due, newCard: null };
  const newCard = due.fire[at];
  return { fire: due.fire.slice(0, at + 1), firedUpTo: newCard.end, newCard };
}

/**
 * Start the next card from the words after a "new customer" command.
 * `end` is where the command ends in the committed text. Tap edits made
 * after that point move with the text; earlier ones belonged to the old card.
 */
export function afterNewCard({ segments, edits = [], firedUpTo = 0 }, end) {
  const committed = (segments ?? []).filter((s) => s && s.trim()).join('\n');
  const rest = committed.slice(end).replace(/^[\s,.;:!?।]+/, '');
  const cut = committed.length - rest.length;
  return {
    segments: rest ? [rest] : [],
    edits: edits.filter((e) => e.at >= cut).map((e) => ({ ...e, at: e.at - cut })),
    firedUpTo: Math.max(0, firedUpTo - cut),
  };
}

/**
 * Whether a command ending at `end` is the last word of its stretch of speech
 * (nothing but punctuation follows it before the next pause). "send" is only
 * acted on then, so "send it tomorrow" or "send ... chest 40" never sends.
 */
export function endsUtterance(text, end) {
  const rest = String(text ?? '').slice(end);
  const nl = rest.indexOf('\n');
  return /^[\s.,;:!?।]*$/.test(nl < 0 ? rest : rest.slice(0, nl));
}

/**
 * The last few words of the committed text, for a reconnecting stream's
 * `previous_text` (the service asks for under 50 characters). Cut at a word.
 */
export function contextTail(text, max = 50) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(-max);
  const space = cut.indexOf(' ');
  return space >= 0 ? cut.slice(space + 1) : cut;
}

/** Errors after which streaming is given up for the browser's own recogniser. */
const GIVE_UP = new Set(['auth_error', 'quota_exceeded', 'rate_limited', 'resource_exhausted', 'input_error', 'invalid_request', 'chunk_size_exceeded']);
/** Errors after which a fresh session (new token) is worth one try. */
const RECONNECT = new Set(['session_time_limit_exceeded', 'insufficient_audio_activity', 'transcriber_error', 'queue_overflow', 'error']);

/**
 * What one message from the realtime socket means for the screen.
 * @returns {{ kind:'started'|'partial'|'committed'|'error'|'ignore', text?:string, action?:'fallback'|'reconnect'|'ignore', error?:string }}
 */
export function readStreamMessage(msg) {
  const type = msg?.message_type;
  if (type === 'session_started') return { kind: 'started' };
  if (type === 'partial_transcript') return { kind: 'partial', text: String(msg.text ?? '').trim() };
  if (type === 'committed_transcript') return { kind: 'committed', text: String(msg.text ?? '').trim() };
  if (typeof type === 'string' && (msg.error || GIVE_UP.has(type) || RECONNECT.has(type))) {
    let action = 'ignore';
    if (GIVE_UP.has(type)) action = 'fallback';
    else if (RECONNECT.has(type)) action = 'reconnect';
    return { kind: 'error', action, error: type };
  }
  return { kind: 'ignore' };
}

/**
 * The browser recogniser's result list since `resultIndex`: final results
 * (each to be committed once) and the tentative words after them.
 * `pick` chooses among a final result's alternatives (best first).
 */
export function readRecognition(results, resultIndex = 0, pick = null) {
  const finals = [];
  let interim = '';
  for (let i = resultIndex; i < (results?.length ?? 0); i++) {
    const res = results[i];
    if (!res) continue;
    if (res.isFinal) {
      const alts = [];
      for (let a = 0; a < (res.length ?? 0); a++) if (res[a]?.transcript) alts.push(res[a].transcript.trim());
      const text = (pick && alts.length > 1 ? pick(alts) : alts[0]) ?? '';
      if (text.trim()) finals.push(text.trim());
    } else {
      interim += res[0]?.transcript ?? '';
    }
  }
  return { finals, interim: interim.replace(/\s+/g, ' ').trim() };
}
