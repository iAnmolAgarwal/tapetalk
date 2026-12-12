import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createSettle, observe, resetSettle, SETTLE_MS } from '../../src/core/settle.js';

const v = (field, value, committed = false, step = undefined) => ({ field, value, committed, step });

describe('settle: when a value is read back', () => {
  test('a committed value is read at once, and only once', () => {
    const s = createSettle();
    assert.deepEqual(observe(s, [v('chest', 40, true)], 0).due, [{ field: 'chest', value: 40 }]);
    assert.deepEqual(observe(s, [v('chest', 40, true)], 50).due, []);
  });

  test('a tentative value waits until it has been unchanged for 400 ms', () => {
    const s = createSettle();
    let r = observe(s, [v('chest', 4)], 0);
    assert.deepEqual(r.due, []);
    assert.equal(r.wait, SETTLE_MS);
    r = observe(s, [v('chest', 40)], 100); // the recogniser grows "4" into "40"
    assert.deepEqual(r.due, []);
    assert.equal(r.wait, SETTLE_MS);
    assert.deepEqual(observe(s, [v('chest', 40)], 499).due, []);
    assert.deepEqual(observe(s, [v('chest', 40)], 500).due, [{ field: 'chest', value: 40 }]);
  });

  test('"no, 41" and undo read the new value', () => {
    const s = createSettle();
    observe(s, [v('chest', 40, true)], 0);
    assert.deepEqual(observe(s, [v('chest', 41, true)], 1000).due, [{ field: 'chest', value: 41 }]);
    assert.deepEqual(observe(s, [v('chest', 40, true)], 2000).due, [{ field: 'chest', value: 40 }]);
  });

  test('values are read in the order they were first heard', () => {
    const s = createSettle();
    observe(s, [v('chest', 40)], 0);
    const r = observe(s, [v('chest', 40), v('waist', 34, true, 'b')], 450);
    assert.deepEqual(r.due.map((d) => d.field), ['chest', 'waist']);
  });

  test('one step that changes many values is not read value by value', () => {
    const s = createSettle();
    const r = observe(s, [v('chest', 101.5, true, 'cm'), v('waist', 86.5, true, 'cm'), v('neck', 38, true, 'cm')], 0);
    assert.deepEqual(r.due, []);
    assert.deepEqual(observe(s, [v('chest', 101.5, true, 'cm'), v('waist', 86.5, true, 'cm'), v('neck', 38, true, 'cm')], 10).due, []);
  });

  test('values already on the card when it opened are not read', () => {
    const s = createSettle({ chest: 40 });
    assert.deepEqual(observe(s, [v('chest', 40, true)], 0).due, []);
    resetSettle(s, {});
    assert.deepEqual(observe(s, [v('chest', 40, true)], 0).due, [{ field: 'chest', value: 40 }]);
  });

  test('a removed value is forgotten, so it is read again when it comes back', () => {
    const s = createSettle();
    observe(s, [v('chest', 40, true)], 0);
    observe(s, [], 100);
    assert.deepEqual(observe(s, [v('chest', 40, true)], 200).due, [{ field: 'chest', value: 40 }]);
  });
});

import { holdWait, QUIET_AFTER_FINAL_MS, QUIET_AFTER_PARTIAL_MS, HOLD_MAX_MS } from '../../src/core/settle.js';

describe('settle: loudspeaker read-back waits for a pause in the words', () => {
  const base = { heardAt: 0, finalLast: false, tentative: true, heldSince: 0 };
  test('while words are still tentative, it waits for them to stop changing', () => {
    assert.equal(holdWait({ ...base, now: 500 }), QUIET_AFTER_PARTIAL_MS - 500);
    // Hindi partials can come over a second apart: still holding at 1.3 s.
    assert.ok(holdWait({ ...base, now: 1300 }) > 0);
    assert.equal(holdWait({ ...base, now: QUIET_AFTER_PARTIAL_MS }), 0);
  });
  test('after the recogniser closes the utterance, a short wait is enough', () => {
    const closed = { ...base, finalLast: true, tentative: false };
    assert.equal(holdWait({ ...closed, now: 200 }), QUIET_AFTER_FINAL_MS - 200);
    assert.equal(holdWait({ ...closed, now: QUIET_AFTER_FINAL_MS }), 0);
  });
  test('new tentative words after a close hold it again', () => {
    assert.ok(holdWait({ ...base, finalLast: true, tentative: true, now: QUIET_AFTER_FINAL_MS + 10 }) > 0);
  });
  test('nothing is held for ever', () => {
    assert.equal(holdWait({ ...base, heardAt: HOLD_MAX_MS - 10, now: HOLD_MAX_MS }), 0);
  });
  test('nothing heard for a while: plays at once', () => {
    assert.equal(holdWait({ ...base, heardAt: 0, heldSince: 10_000, now: 10_000 }), 0);
  });
});
