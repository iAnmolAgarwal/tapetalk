import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { replay } from '../../src/core/session.js';
import {
  nameKey, matchCustomers, customersFrom, lastOrderFor, toRecord, isDirty, ackBackup, setStatus, serverBody,
  mergePulled, backupState, duePending, retryAfter, dueOf, sortOrders,
} from '../../src/core/order.js';

const NOW = new Date(2026, 11, 11, 11, 0);
const run = (text) => replay(text, { now: NOW });
const at = (d) => `2026-12-${String(d).padStart(2, '0')}T10:00:00.000Z`;
const rec = (id, phone, name, text, day) => ({ ...toRecord(run(text).card, { id, now: at(day) }), customer: { phone, name } });

describe('customer by name', () => {
  test('sound keys meet across spellings and scripts', () => {
    assert.equal(nameKey('Ramesh'), nameKey('रमेश'));
    assert.equal(nameKey('Ravi'), nameKey('Rawi'));
    assert.equal(nameKey('Sunita'), nameKey('सुनीता'));
    assert.equal(nameKey('Ramesh (sample)'), nameKey('Ramesh'));
    assert.notEqual(nameKey('Ramesh'), nameKey('Rajesh'));
    assert.notEqual(nameKey('Ravi'), nameKey('Rohit'));
  });

  const customers = customersFrom([
    rec('1', '9876543210', 'Ramesh (sample)', 'shirt chest 40', 1),
    rec('2', '9123456780', 'Ravi Kumar', 'shirt chest 38', 2),
    rec('3', '9000003210', 'Ravi Shankar', 'pant waist 32', 3),
    rec('4', '9555512345', 'Sunita', 'blouse bust 34', 4),
  ]);

  test('one match loads, several make a list (latest first)', () => {
    assert.deepEqual(matchCustomers(customers, { name: 'Ramesh' }).map((c) => c.phone), ['9876543210']);
    assert.deepEqual(matchCustomers(customers, { name: 'रमेश' }).map((c) => c.phone), ['9876543210']);
    assert.deepEqual(matchCustomers(customers, { name: 'Ravi' }).map((c) => c.phone), ['9000003210', '9123456780']);
    assert.deepEqual(matchCustomers(customers, { name: 'Ravi Kumar' }).map((c) => c.phone), ['9123456780']);
    assert.deepEqual(matchCustomers(customers, { name: 'Mohan' }), []);
  });

  test('"Ravi ending 3210" narrows by the last four digits', () => {
    const r = run('Ravi ending 3210');
    assert.deepEqual(r.card.customer, { phone: '', name: 'Ravi', ending: '3210' });
    assert.deepEqual(matchCustomers(customers, r.card.customer).map((c) => c.phone), ['9000003210']);
    assert.deepEqual(run('customer Ravi ending three two one zero').card.customer.ending, '3210');
  });

  test('the customers store keeps the latest name and measurements per garment', () => {
    const list = customersFrom([
      rec('a', '9876543210', 'Ramesh', 'shirt chest 40', 1),
      rec('b', '9876543210', '', 'shirt chest 41 pant waist 34', 5),
    ]);
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'Ramesh');
    assert.deepEqual(list[0].lastByGarment.shirt.measurements, { chest: 41 });
    assert.equal(list[0].lastByGarment.pant.cardId, 'b');
  });

  test('last order for a garment skips the card being made', () => {
    const cards = [rec('a', '9876543210', 'R', 'shirt chest 40', 1), rec('b', '9876543210', 'R', 'shirt chest 41', 5)];
    assert.equal(lastOrderFor(cards, '9876543210', 'shirt').cardId, 'b');
    assert.equal(lastOrderFor(cards, '9876543210', 'shirt', { excludeId: 'b' }).cardId, 'a');
    assert.equal(lastOrderFor(cards, '9876543210', 'pant'), null);
  });
});

describe('revisions and backup', () => {
  const first = toRecord(run('customer 98765 43210 shirt chest 40').card, { id: 'c1', serial: 7, now: at(1), transcript: 'x' });

  test('a new record starts at rev 1, not backed up', () => {
    assert.equal(first.rev, 1);
    assert.equal(first.backedUpRev, 0);
    assert.equal(first.serial, 7);
    assert.ok(isDirty(first));
    assert.equal(backupState(first), 'phone');
  });

  test('a change bumps rev; saving the same card again does not', () => {
    const same = toRecord(run('customer 98765 43210 shirt chest 40').card, { prev: first, now: at(2), transcript: 'x' });
    assert.equal(same, first);
    const next = toRecord(run('customer 98765 43210 shirt chest 41').card, { prev: first, now: at(2), transcript: 'y' });
    assert.equal(next.rev, 2);
    assert.equal(next.createdAt, first.createdAt);
    assert.equal(next.serial, 7);
  });

  test('an acknowledged rev clears dirty, unless a newer change came meanwhile', () => {
    const backed = ackBackup(first, 1);
    assert.ok(!isDirty(backed));
    assert.equal(backupState(backed), 'backedUp');
    const changed = toRecord(run('customer 98765 43210 shirt chest 42').card, { prev: backed, now: at(3), transcript: 'z' });
    assert.ok(isDirty(ackBackup(changed, 1)));
    assert.equal(ackBackup(ackBackup(changed, 2), 1).backedUpRev, 2);
  });

  test('Ready and Delivered bump rev once', () => {
    const r = setStatus(ackBackup(first, 1), 'ready', at(4));
    assert.equal(r.status, 'ready');
    assert.equal(r.rev, 2);
    assert.ok(isDirty(r));
    assert.equal(setStatus(r, 'ready'), r);
    assert.equal(setStatus(r, 'lost'), r);
  });

  test('the server body leaves out what only the phone needs and values it would refuse', () => {
    const body = serverBody({ ...first, backedUpRev: 1, paid: { amount: 1 }, messages: [{ kind: 'receipt' }],
      measurements: { chest: 40, waist: -1 }, advance: -5 });
    assert.equal(body.backedUpRev, undefined);
    assert.equal(body.paid, undefined);
    assert.equal(body.messages, undefined);
    assert.deepEqual(body.measurements, { chest: 40 });
    assert.equal(body.advance, null);
    assert.equal(body.rev, 1);
  });

  test('pull: the newer rev wins, unsent phone changes stay, paid comes from the server', () => {
    const entry = (rev, chest) => ({ id: 'c1', rev, status: 'taken', paid: { amount: 300 }, card: { ...first, rev, measurements: { chest } } });
    const fresh = mergePulled(null, entry(3, 44));
    assert.equal(fresh.rev, 3);
    assert.equal(fresh.backedUpRev, 3);
    assert.deepEqual(fresh.paid, { amount: 300 });
    const local = { ...first, rev: 5, backedUpRev: 2 };
    const kept = mergePulled(local, entry(3, 44));
    assert.equal(kept.rev, 5);
    assert.equal(kept.backedUpRev, 3);
    assert.ok(isDirty(kept));
    assert.deepEqual(kept.paid, { amount: 300 });
  });

  test('pull: message history from the phone survives, the server adds what it knows, the rating arrives', () => {
    const mine = { kind: 'receipt', state: 'manual', at: '2026-12-11T10:00:00.000Z', waLink: 'https://wa.me/91' };
    const theirs = [
      { kind: 'receipt', state: 'manual', at: '2026-12-11T09:59:59.000Z' },
      { kind: 'ready', state: 'manual', at: '2026-12-12T10:00:00.000Z' },
    ];
    const rating = { stars: 5, ratedAt: '2026-12-13T10:00:00.000Z' };
    const entry = { id: 'c1', rev: 4, status: 'ready', rating, messages: theirs, card: { ...first, rev: 4 } };
    const newer = mergePulled({ ...first, rev: 2, backedUpRev: 2, messages: [mine] }, entry);
    assert.deepEqual(newer.messages.find((m) => m.kind === 'receipt'), mine);
    assert.equal(newer.messages.find((m) => m.kind === 'ready').state, 'manual');
    assert.deepEqual(newer.rating, rating);
    // A server copy with no message list keeps the phone's.
    const bare = mergePulled({ ...first, rev: 2, backedUpRev: 2, messages: [mine] }, { id: 'c1', rev: 5, card: { ...first, rev: 5 } });
    assert.deepEqual(bare.messages, [mine]);
    assert.equal(serverBody({ ...newer }).rating, undefined);
  });
});

describe('cloth photos and money still due', () => {
  const first = toRecord(run('customer 98765 43210 shirt chest 40').card, { id: 'c1', serial: 7, now: at(1), transcript: 'x' });
  test('the server body carries photo ids only', () => {
    const body = serverBody({ ...first, photos: [{ id: 'ph_aaaaaa', data: 'data:image/jpeg;base64,AAAA', up: false }] });
    assert.deepEqual(body.photos, [{ id: 'ph_aaaaaa' }]);
  });
  test('a pull keeps the pictures this phone holds, by id', () => {
    const local = { ...first, rev: 2, backedUpRev: 2, photos: [{ id: 'ph_aaaaaa', data: 'data:image/jpeg;base64,AAAA', up: true }] };
    const entry = { id: 'c1', rev: 3, status: 'taken', card: { ...first, rev: 3, photos: [{ id: 'ph_aaaaaa' }, { id: 'ph_bbbbbb' }] } };
    const merged = mergePulled(local, entry);
    assert.deepEqual(merged.photos, [
      { id: 'ph_aaaaaa', data: 'data:image/jpeg;base64,AAAA', up: true },
      { id: 'ph_bbbbbb', up: true },
    ]);
  });
  test('due = total - advance - paid by link - collected, never below 0', () => {
    const rec = { items: [{ garment: 'shirt', qty: 2, price: 600 }, { garment: 'pant', qty: 1, price: 700 }], advance: 500 };
    assert.equal(dueOf(rec), 1400);
    assert.equal(dueOf({ ...rec, paid: { amount: 400 } }), 1000);
    assert.equal(dueOf({ ...rec, paid: { amount: 400 }, collected: 1000 }), 0);
    assert.equal(dueOf({ ...rec, collected: 5000 }), 0);
    assert.equal(dueOf({ items: [{ garment: 'shirt' }] }), null);
  });
});

describe('pending messages', () => {
  test('go in order; one that must wait holds back the rest', () => {
    const list = [{ key: 2, nextAt: 0 }, { key: 1, nextAt: 0 }, { key: 3, nextAt: 500 }, { key: 4, nextAt: 0 }];
    assert.deepEqual(duePending(list, 100).map((p) => p.key), [1, 2]);
    assert.deepEqual(duePending(list, 1000).map((p) => p.key), [1, 2, 3, 4]);
  });

  test('retry waits grow and stop at ten minutes', () => {
    assert.equal(retryAfter(0), 15000);
    assert.equal(retryAfter(1), 30000);
    assert.equal(retryAfter(20), 600000);
  });
});

describe('Orders tab order', () => {
  const o = (id, status, promisedDate, extra = {}) => ({ id, status, promisedDate, ...extra });
  test('undated orders never sort above orders due today, whatever the list order', () => {
    const list = [
      o('undated', 'taken', null, { serial: 9 }),
      o('ready', 'ready', '2026-12-01', { updatedAt: at(5) }),
      o('today', 'taken', '2026-12-12', { serial: 2 }),
      o('late', 'taken', '2026-12-10', { serial: 1 }),
      o('done', 'delivered', '2026-12-02', { updatedAt: at(6) }),
      o('later', 'taken', '2026-12-15', { serial: 3 }),
    ];
    const want = ['late', 'today', 'later', 'undated', 'ready', 'done'];
    assert.deepEqual(sortOrders(list, '2026-12-12').map((r) => r.id), want);
    assert.deepEqual(sortOrders([...list].reverse(), '2026-12-12').map((r) => r.id), want);
  });
});
