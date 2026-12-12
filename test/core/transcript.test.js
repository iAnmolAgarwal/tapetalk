import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { replay } from '../../src/core/session.js';
import {
  assemble, commandsToFire, afterNewCard, contextTail, readStreamMessage, readRecognition,
} from '../../src/core/transcript.js';

// Friday 27 November 2026.
const NOW = new Date(2026, 10, 27, 11, 0);

/**
 * The page's loop without the page: recogniser events in, the card and the
 * commands fired out. Mirrors update() and nextCard() in public/app.js.
 */
function screen() {
  let s = { segments: [], tentative: '', edits: [], firedUpTo: 0 };
  const fired = [];
  const closed = [];
  let r = null;
  const update = () => {
    const { text, committedLength } = assemble(s.segments, s.tentative);
    r = replay(text, { now: NOW, edits: s.edits });
    const due = commandsToFire(r.commands, { committed: committedLength, firedUpTo: s.firedUpTo });
    s.firedUpTo = due.firedUpTo;
    for (const c of due.fire) {
      fired.push(c.name);
      if (c.name === 'new') {
        closed.push(c.card);
        const tentative = s.tentative;
        s = { ...afterNewCard(s, c.end), tentative };
        update();
        return;
      }
    }
  };
  return {
    partial(text) { s.tentative = text; update(); },
    committed(text) { s.segments.push(text); s.tentative = ''; update(); },
    tap(actions) { s.edits.push({ at: r ? r.text.length : 0, actions }); update(); },
    get card() { return r.card; },
    get text() { return r.text; },
    fired,
    closed,
  };
}

describe('assemble', () => {
  test('committed stretches joined by pauses, then the tentative tail', () => {
    assert.deepEqual(assemble(['chest 40', 'waist 34'], 'sleeve 2'), { text: 'chest 40\nwaist 34\nsleeve 2', committedLength: 17 });
    assert.deepEqual(assemble([], 'chest'), { text: 'chest', committedLength: 0 });
    assert.deepEqual(assemble(['chest 40'], ''), { text: 'chest 40', committedLength: 8 });
    assert.deepEqual(assemble(['', '  ', 'neck 15'], '  '), { text: 'neck 15', committedLength: 7 });
  });
});

describe('commands fire once, and only from committed words', () => {
  test('a command in the tentative tail never fires, however long it stays there', () => {
    const sc = screen();
    sc.committed('customer 98765 43210 Ramesh shirt chest 40');
    for (const t of ['save', 'save', 'save it', 'send']) sc.partial(t);
    assert.deepEqual(sc.fired, []);
    // The recogniser rewrote "save" away before committing: nothing fires.
    sc.committed('waist 34');
    assert.deepEqual(sc.fired, []);
    assert.equal(sc.card.measurements.waist, 34);
  });

  test('the committed command fires exactly once, through later updates', () => {
    const sc = screen();
    sc.committed('chest 40');
    sc.partial('save');
    sc.committed('Save.');
    sc.partial('waist');
    sc.committed('waist 34');
    sc.partial('send');
    sc.committed('Send.');
    sc.tap([{ type: 'set', field: 'neck', value: 15 }]);
    assert.deepEqual(sc.fired, ['save', 'send']);
  });

  test('saying save again after more speech saves again', () => {
    const sc = screen();
    for (const t of ['chest 40', 'save', 'chest 41', 'save']) sc.committed(t);
    assert.deepEqual(sc.fired, ['save', 'save']);
  });

  test('repeat, undo and clear are applied by replay and never fired', () => {
    const sc = screen();
    for (const t of ['shirt chest 40', 'waist 34', 'undo', 'clear', 'undo']) sc.committed(t);
    assert.deepEqual(sc.fired, []);
    assert.deepEqual(sc.card.measurements, { chest: 40 });
  });

  test('"new customer" closes the card and the words after it start the next one', () => {
    const sc = screen();
    sc.committed('customer 98765 43210 Ramesh shirt chest 40 save');
    sc.committed('new customer, customer 91234 56789 pant waist 32');
    sc.committed('save');
    assert.deepEqual(sc.fired, ['save', 'new', 'save']);
    assert.equal(sc.closed[0].customer.phone, '9876543210');
    assert.equal(sc.closed[0].measurements.chest, 40);
    assert.equal(sc.card.customer.phone, '9123456789');
    assert.deepEqual(sc.card.measurements, { waist: 32 });
    assert.ok(!sc.text.includes('Ramesh'));
  });

  test('commands after "new customer" in the same stretch fire for the new card, once', () => {
    const sc = screen();
    sc.committed('chest 40 save new customer chest 38 save');
    assert.deepEqual(sc.fired, ['save', 'new', 'save']);
    assert.deepEqual(sc.card.measurements, { chest: 38 });
  });

  test('commandsToFire stops at the first "new customer"', () => {
    const r = replay('save new customer save', { now: NOW });
    const due = commandsToFire(r.commands, { committed: r.text.length, firedUpTo: 0 });
    assert.deepEqual(due.fire.map((c) => c.name), ['save', 'new']);
    assert.equal(due.newCard.name, 'new');
    assert.equal(due.firedUpTo, due.newCard.end);
  });
});

describe('pauses do not break a measurement', () => {
  test('the recogniser commits at each pause; the card reads across them', () => {
    const sc = screen();
    sc.partial('Inseam');
    sc.committed('Inseam.');
    sc.partial('Sixteen.');
    assert.equal(sc.card.measurements.inseam, 16);
    sc.partial('Sixteen. Hip is 18, and the length is 1');
    assert.equal(sc.card.measurements.length, 1); // tentative and wrong, for now
    sc.committed('Sixteen. Hip is 18, and the length is 16, and inseam is eight.');
    assert.deepEqual(sc.card.measurements, { inseam: 8, hip: 18, length: 16 });
  });

  test('the shirt order from the demo, one stretch per breath, with a correction', () => {
    const sc = screen();
    const lines = [
      'Customer, 98765 43210. Ramesh.', 'Shirt.', 'Chest 40.', 'Waist 34.', 'Shoulder 17 and a half.',
      'Sleeve 24.', 'Length 29.', 'Neck 15.', 'No, chest 41.', 'Delivery Friday.', 'Note, double pocket.', 'Save.', 'Send.',
    ];
    for (const l of lines) { sc.partial(l.slice(0, 4)); sc.committed(l); }
    const c = sc.card;
    assert.equal(c.customer.phone, '9876543210');
    assert.equal(c.customer.name, 'Ramesh');
    assert.equal(c.garment, 'shirt');
    assert.deepEqual(c.measurements, { chest: 41, waist: 34, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 });
    assert.equal(c.deliveryDate, '2026-12-04'); // said on a Friday: the next one
    assert.deepEqual(c.notes, ['double pocket']);
    assert.deepEqual(sc.fired, ['save', 'send']);
  });
});

describe('afterNewCard', () => {
  test('keeps the words after the command and moves later taps with them', () => {
    const segments = ['chest 40', 'new customer, waist 30'];
    const committed = segments.join('\n');
    const end = committed.indexOf('customer') + 'customer'.length;
    const out = afterNewCard({ segments, edits: [{ at: 2, actions: [] }, { at: committed.length, actions: [1] }], firedUpTo: end }, end);
    assert.deepEqual(out.segments, ['waist 30']);
    assert.deepEqual(out.edits, [{ at: 8, actions: [1] }]);
    assert.equal(out.firedUpTo, 0);
  });

  test('nothing after the command: an empty card', () => {
    assert.deepEqual(afterNewCard({ segments: ['save new customer'] }, 17).segments, []);
  });
});

describe('contextTail', () => {
  test('short text as it is; long text cut at a word, under the limit', () => {
    assert.equal(contextTail('chest 40\nwaist 34'), 'chest 40 waist 34');
    const long = 'customer 98765 43210 Ramesh shirt chest 40 waist 34 shoulder 17 and a half';
    const tail = contextTail(long);
    assert.ok(tail.length <= 50);
    assert.ok(long.endsWith(tail));
    assert.ok(long.includes(` ${tail}`), 'starts at a word');
  });
});

describe('readStreamMessage', () => {
  test('transcripts', () => {
    assert.deepEqual(readStreamMessage({ message_type: 'session_started', session_id: 'x' }), { kind: 'started' });
    assert.deepEqual(readStreamMessage({ message_type: 'partial_transcript', text: ' Chest 4 ' }), { kind: 'partial', text: 'Chest 4' });
    assert.deepEqual(readStreamMessage({ message_type: 'committed_transcript', text: 'Chest 40.' }), { kind: 'committed', text: 'Chest 40.' });
    assert.deepEqual(readStreamMessage({ message_type: 'committed_transcript' }), { kind: 'committed', text: '' });
  });

  test('errors: give up, try a new session, or carry on', () => {
    for (const t of ['auth_error', 'quota_exceeded', 'rate_limited', 'resource_exhausted']) {
      assert.equal(readStreamMessage({ message_type: t, error: 'x' }).action, 'fallback', t);
    }
    for (const t of ['session_time_limit_exceeded', 'transcriber_error', 'insufficient_audio_activity']) {
      assert.equal(readStreamMessage({ message_type: t, error: 'x' }).action, 'reconnect', t);
    }
    assert.equal(readStreamMessage({ message_type: 'commit_throttled', error: 'x' }).action, 'ignore');
    assert.deepEqual(readStreamMessage({ message_type: 'something_new' }), { kind: 'ignore' });
    assert.deepEqual(readStreamMessage(null), { kind: 'ignore' });
  });
});

describe('readRecognition', () => {
  const result = (isFinal, ...alts) => Object.assign(alts.map((transcript) => ({ transcript })), { isFinal });

  test('final results are committed once each; the rest is the tentative tail', () => {
    const results = [result(true, 'chest 40'), result(true, ' waist 34 '), result(false, 'sleeve '), result(false, '24')];
    assert.deepEqual(readRecognition(results, 1), { finals: ['waist 34'], interim: 'sleeve 24' });
    assert.deepEqual(readRecognition(results, 0).finals, ['chest 40', 'waist 34']);
  });

  test('pick chooses among the alternatives of a final result', () => {
    const results = [result(true, 'chess forty', 'chest forty')];
    const pick = (alts) => alts.find((a) => a.startsWith('chest'));
    assert.deepEqual(readRecognition(results, 0, pick).finals, ['chest forty']);
    assert.deepEqual(readRecognition(results, 0).finals, ['chess forty']);
  });
});

describe('endsUtterance: "send" only as the last word', async () => {
  const { endsUtterance } = await import('../../src/core/transcript.js');
  test('a whole utterance or its last word', () => {
    assert.equal(endsUtterance('send', 4), true);
    assert.equal(endsUtterance('chest 40 send.', 13), true);
    assert.equal(endsUtterance('chest 40 send\nwaist 34', 13), true);
  });
  test('not when more words follow before the pause', () => {
    assert.equal(endsUtterance('send chest 40', 4), false);
    assert.equal(endsUtterance('send it tomorrow\nok', 4), false);
  });
});
