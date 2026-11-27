import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance, bestTranscript } from '../../src/core/parse.js';

const NOW = new Date(2026, 10, 27, 11, 0);
const parse = (text, opts = {}) => parseUtterance(text, { now: NOW, garment: 'shirt', ...opts });
const set = (field, value) => ({ type: 'set', field, value });

describe('misheard field words before a number', () => {
  test('a full shirt read with clipped words', () => {
    assert.deepEqual(
      parse('chess forty waste thirty four soldier seventeen and a half sleep twenty four lent twenty nine nick fifteen'),
      {
        actions: [set('chest', 40), set('waist', 34), set('shoulder', 17.5), set('sleeve', 24), set('length', 29), set('neck', 15)],
        leftover: [],
      },
    );
  });

  const cases = [
    ['jest 40', 'chest'], ['chested 40', 'chest'], ['test 40', 'chest'],
    ['west 32', 'waist'], ['vest 32', 'waist'], ['based 32', 'waist'],
    ['sleeves 24', 'sleeve'], ['slave 24', 'sleeve'], ['leave 24', 'sleeve'],
    ['neg 15', 'neck'], ['knack 15', 'neck'], ['next 15', 'neck'],
    ['link 29', 'length'], ['lens 29', 'length'],
    ['shoulders 17', 'shoulder'], ['solder 17', 'shoulder'],
    ['hit 40', 'hip'], ['heap 40', 'hip'], ['ship 40', 'hip'],
    ['tie 22', 'thigh'], ['thy 22', 'thigh'], ['high 22', 'thigh'],
    ['need 15', 'knee'], ['nee 15', 'knee'], ['ni 15', 'knee'],
    ['button 12', 'bottom'], ['in seam 30', 'inseam'], ['insim 30', 'inseam'], ['in seem 30', 'inseam'],
    ['cough 9', 'cuff'], ['cup 9', 'cuff'],
  ];
  for (const [text, field] of cases) {
    test(`"${text}" is ${field}`, () => {
      const { actions, leftover } = parse(text);
      assert.equal(actions.length, 1);
      assert.equal(actions[0].field, field);
      assert.deepEqual(leftover, []);
    });
  }
});

describe('ordinary words are left alone', () => {
  test('no number after the word, no rewrite', () => {
    assert.deepEqual(parse('test the zip').actions, []);
    assert.deepEqual(parse('test the zip').leftover, ['test', 'zip']);
  });

  test('a note keeps its words', () => {
    assert.deepEqual(parse('note test for fitting').actions, [{ type: 'note', text: 'test for fitting' }]);
    assert.deepEqual(parse('note button should be steel').actions, [{ type: 'note', text: 'button should be steel' }]);
  });

  test('"next" after a value still means the next field', () => {
    assert.deepEqual(parse('chest 40 next 15').actions, [set('chest', 40), set('waist', 15)]);
  });
});

describe('number confusions after a field word', () => {
  test('misheard number at the end of the value', () => {
    assert.deepEqual(parse('chest for waist ate').actions, [set('chest', 4), set('waist', 8)]);
    assert.deepEqual(parse('neck won inch').actions, [{ type: 'unit', unit: 'in' }, set('neck', 1)]);
    assert.deepEqual(parse('sleeve tree').actions, [set('sleeve', 3)]);
    assert.deepEqual(parse('waist too').actions, [set('waist', 2)]);
  });

  test('"to" and "for" before a real number stay fillers', () => {
    assert.deepEqual(parse('waist to forty').actions, [set('waist', 40)]);
    assert.deepEqual(parse('chest for 38').actions, [set('chest', 38)]);
  });

  test('a misheard field word followed by a misheard number', () => {
    assert.deepEqual(parse('chess fore').actions, [set('chest', 4)]);
  });

  test('"fourty" is forty', () => {
    assert.deepEqual(parse('chest fourty waist thirty four').actions, [set('chest', 40), set('waist', 34)]);
  });
});

describe('bestTranscript', () => {
  test('fewest leftover words wins', () => {
    const alts = ['chest forty wasted thirty four', 'chest forty waist thirty four'];
    assert.equal(bestTranscript(alts), alts[1]);
  });

  test('ties go to the earlier candidate', () => {
    assert.equal(bestTranscript(['chest 40', 'chest 41']), 'chest 40');
  });

  test('uses the context and handles no candidates', () => {
    assert.equal(bestTranscript(['40 34', 'forty thirty four'], { garment: 'shirt' }), '40 34');
    assert.equal(bestTranscript([]), undefined);
  });
});
