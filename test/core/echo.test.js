import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isEcho, meaningOf, recentPlays, ECHO_WINDOW_MS } from '../../src/core/echo.js';

const played = (text, start, end = start + 1200) => ({ text, start, end });

describe('echo guard', () => {
  test('the same meaning in other words, digits or script', () => {
    assert.deepEqual(meaningOf('Chest, forty one.'), meaningOf('chest 41'));
    assert.deepEqual(meaningOf('छाती इकतालीस'), meaningOf('छाती 41'));
    assert.deepEqual(meaningOf('seventeen and a half'), meaningOf('17.5'));
    assert.deepEqual(meaningOf('साढ़े सत्रह'), meaningOf('17.5'));
    assert.deepEqual(meaningOf('सेव हो गया।'), meaningOf('save हो गया'));
  });

  test('a phrase matching a clip played under 4 seconds ago is dropped', () => {
    const plays = [played('chest forty one', 10_000, 11_200)];
    assert.equal(isEcho('Chest 41.', plays, 11_500), true);
    assert.equal(isEcho('chest 41', plays, 11_200 + ECHO_WINDOW_MS - 1), true);
    assert.equal(isEcho('Saved.', [played('Saved.', 0, 600)], 2000), true);
  });

  test('the same phrase later is kept', () => {
    const plays = [played('chest forty one', 10_000, 11_200)];
    assert.equal(isEcho('chest 41', plays, 11_200 + ECHO_WINDOW_MS + 1), false);
  });

  test('a correction, a different value or more words are kept', () => {
    const plays = [played('chest forty', 10_000, 11_000)];
    assert.equal(isEcho('no, 41', plays, 11_100), false);
    assert.equal(isEcho('chest 41', plays, 11_100), false);
    assert.equal(isEcho('chest 40 waist 34', plays, 11_100), false);
    assert.equal(isEcho('', plays, 11_100), false);
  });

  test('a phrase heard before the clip started is not its echo', () => {
    assert.equal(isEcho('chest 40', [played('chest forty', 10_000)], 9_000), false);
  });

  test('old plays are forgotten', () => {
    const plays = [played('a', 0, 1000), played('b', 9000, 10_000)];
    assert.deepEqual(recentPlays(plays, 10_500).map((p) => p.text), ['b']);
  });
});
