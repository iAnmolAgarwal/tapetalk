/**
 * When a heard value is ready to be read back.
 *
 * A value "settles" when the words that set it are committed by the
 * recogniser, or when it has stayed the same in the running (tentative) text
 * for SETTLE_MS. A settled value is read back once; if it changes later
 * ("no, 41", "undo", a rewrite by the recogniser) the new value is read back.
 *
 * A step that changes many values at once (a switch to cm, "same as last
 * time") is not read value by value: those values are marked as heard
 * silently, so the earphone is not filled with a list.
 *
 * Pure: the page calls observe() after every change and again after
 * `wait` ms when it asks for that.
 */

export const SETTLE_MS = 400;
/** A single step that changes this many values or more is not read back value by value. */
export const BULK = 3;

/**
 * @returns {{ fields: Map<string,{ value:number, since:number }>, spoken: Map<string,number> }}
 */
export function createSettle(initial = {}) {
  const spoken = new Map(Object.entries(initial).filter(([, v]) => Number.isFinite(v)));
  return { fields: new Map(), spoken };
}

/**
 * Look at the card as it stands now.
 *
 * @param {ReturnType<typeof createSettle>} state changed in place
 * @param {{ field:string, value:number, committed:boolean, step?:string }[]} values every
 *   measurement on the card. `committed`: the words behind it are final (or it came from a tap).
 *   `step`: an id of the change that produced it; values sharing one step changed together.
 * @param {number} now ms
 * @returns {{ due: { field:string, value:number }[], wait: number|null }} values to read
 *   back now, in the order they were first heard, and when to look again (ms), if a value
 *   is still settling
 */
export function observe(state, values, now, { settleMs = SETTLE_MS, bulk = BULK } = {}) {
  const present = new Set();
  for (const { field, value } of values) {
    present.add(field);
    const t = state.fields.get(field);
    if (!t || t.value !== value) state.fields.set(field, { value, since: now });
  }
  for (const f of [...state.fields.keys()]) if (!present.has(f)) state.fields.delete(f);
  for (const f of [...state.spoken.keys()]) if (!present.has(f)) state.spoken.delete(f);

  const ready = [];
  let wait = null;
  for (const { field, value, committed, step } of values) {
    if (state.spoken.get(field) === value) continue;
    const t = state.fields.get(field);
    const age = now - t.since;
    if (committed || age >= settleMs) ready.push({ field, value, step, since: t.since });
    else wait = Math.min(wait ?? Infinity, settleMs - age);
  }

  const perStep = new Map();
  for (const r of ready) if (r.step) perStep.set(r.step, (perStep.get(r.step) ?? 0) + 1);
  const due = [];
  for (const r of ready) {
    state.spoken.set(r.field, r.value);
    if (r.step && perStep.get(r.step) >= bulk) continue;
    due.push(r);
  }
  due.sort((a, b) => a.since - b.since);
  return { due: due.map(({ field, value }) => ({ field, value })), wait };
}

/** Forget everything (a new card), treating `initial` as already heard. */
export function resetSettle(state, initial = {}) {
  state.fields.clear();
  state.spoken = new Map(Object.entries(initial).filter(([, v]) => Number.isFinite(v)));
}

/** Loudspeaker read-back: quiet wanted after the recogniser closes an utterance. */
export const QUIET_AFTER_FINAL_MS = 700;
/** While words are still tentative they can come a second or more apart: wait this long with no change. */
export const QUIET_AFTER_PARTIAL_MS = 2000;
/** A read-back is never held longer than this, whatever is heard. */
export const HOLD_MAX_MS = 15000;

/**
 * On a loudspeaker the microphone is muted while a clip plays, so a read-back must not start
 * while the tailor is still talking. How long a held read-back should still wait.
 *
 * @param {{ now:number, heardAt:number, finalLast:boolean, tentative:boolean, heldSince:number }} s
 *   heardAt: when the heard words last changed; finalLast: that change was a committed utterance;
 *   tentative: words not yet committed are on screen; heldSince: when the first waiting clip came
 * @returns {number} ms still to wait; 0 means play now
 */
export function holdWait({ now, heardAt, finalLast, tentative, heldSince }) {
  const need = finalLast && !tentative ? QUIET_AFTER_FINAL_MS : QUIET_AFTER_PARTIAL_MS;
  const left = Math.min(need - (now - heardAt), HOLD_MAX_MS - (now - heldSince));
  return left > 0 ? left : 0;
}
