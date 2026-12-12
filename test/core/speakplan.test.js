import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  clipCatalog, speakValue, speakField, speakWarning, speakPhrase, captionOf, PHRASE_NAMES,
} from '../../src/core/speakplan.js';
import { FIELDS, GARMENTS } from '../../src/core/garments.js';

const index = (lang) => {
  const file = fileURLToPath(new URL(`../../public/clips/${lang}.json`, import.meta.url));
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
};

const FRACTIONS = [0, 0.25, 0.5, 0.75];

// Clips not yet recorded (run tools/make-clips.mjs with a voice key to add them). Until then the
// player skips a missing clip, so the read-back says the value without the garment name.
const NOT_YET_RECORDED = new Set(['g.sherwani', 'g.waistcoat']);

for (const lang of ['en', 'hi']) {
  describe(`speak plan (${lang})`, () => {
    const idx = index(lang);

    test('the generated index exists and holds every catalog clip', () => {
      assert.ok(idx, `public/clips/${lang}.json is missing: run tools/make-clips.mjs`);
      assert.ok(existsSync(fileURLToPath(new URL(`../../public/clips/${idx.file}`, import.meta.url))));
      for (const name of Object.keys(clipCatalog(lang))) {
        if (NOT_YET_RECORDED.has(name)) continue;
        const c = idx.clips[name];
        assert.ok(c, `${name} is not in the sprite`);
        assert.ok(c.len > 0.05 && c.len < 4, `${name} has an odd length ${c.len}`);
        assert.ok(c.start >= 0 && c.start + c.len <= idx.total + 1e-6, `${name} is outside the sprite`);
      }
    });

    test('every value 1 to 200 with every fraction maps to clips in the index, inches and cm', () => {
      for (let n = 1; n <= 200; n++) {
        for (const f of FRACTIONS) {
          for (const unit of ['in', 'cm']) {
            const names = speakValue(n + f, { unit, lang });
            assert.ok(names.length > 0, `${n + f} says nothing`);
            for (const c of names) assert.ok(idx.clips[c], `${n + f} ${unit} needs ${c}, which is missing`);
          }
        }
      }
    });

    test('every field and garment has a clip, and field + value works for each', () => {
      for (const id of Object.keys(FIELDS)) {
        for (const c of speakField(id, 17.5, { lang })) assert.ok(idx.clips[c], c);
      }
      for (const id of Object.keys(GARMENTS)) assert.ok(idx.clips[`g.${id}`] || NOT_YET_RECORDED.has(`g.${id}`), id);
      for (const p of PHRASE_NAMES) assert.ok(idx.clips[`p.${p}`], p);
    });

    test('bigger numbers and odd decimals are put together from parts that exist', () => {
      for (const v of [201, 250, 400, 999, 1000, 1300, 12500, 100000, 250000, 40.3, 17.125, 0.5, 0.25, 0.75]) {
        for (const c of speakValue(v, { lang })) assert.ok(idx.clips[c], `${v} needs ${c}`);
      }
    });
  });
}

describe('speak plan: what is said', () => {
  test('English halves and quarters', () => {
    assert.deepEqual(speakValue(41, { lang: 'en' }), ['n.41']);
    assert.deepEqual(speakValue(17.5, { lang: 'en' }), ['n.17', 'fr.half']);
    assert.deepEqual(speakValue(17.25, { lang: 'en' }), ['n.17', 'fr.quarter']);
    assert.deepEqual(speakValue(14.75, { lang: 'en' }), ['n.14', 'fr.threeQuarters']);
    assert.deepEqual(speakValue(0.5, { lang: 'en' }), ['fr.halfOnly']);
  });

  test('centimetres in English say point five', () => {
    assert.deepEqual(speakValue(101.5, { unit: 'cm', lang: 'en' }), ['n.101', 'w.point', 'n.5']);
  });

  test('Hindi forms: saadhe, sava, paune, dedh, dhai', () => {
    assert.deepEqual(speakValue(17.5, { lang: 'hi' }), ['fr.saadhe', 'n.17']);
    assert.deepEqual(speakValue(17.25, { lang: 'hi' }), ['fr.sava', 'n.17']);
    assert.deepEqual(speakValue(14.75, { lang: 'hi' }), ['fr.paune', 'n.15']);
    assert.deepEqual(speakValue(1.5, { lang: 'hi' }), ['fr.dedh']);
    assert.deepEqual(speakValue(2.5, { lang: 'hi' }), ['fr.dhai']);
    assert.deepEqual(speakValue(200.75, { lang: 'hi' }), ['fr.paune', 'n.2', 'w.hundred', 'n.1']);
  });

  test('field, warning and phrase', () => {
    assert.deepEqual(speakField('chest', 41, { lang: 'en' }), ['f.chest', 'n.41']);
    assert.deepEqual(speakWarning('chest', 400, { lang: 'en' }), ['f.chest', 'n.4', 'w.hundred', 'p.check']);
    assert.deepEqual(speakPhrase('saved'), ['p.saved']);
    assert.deepEqual(speakPhrase('nope'), []);
  });

  test('a caption reads the clips as words', () => {
    assert.equal(captionOf(['f.chest', 'n.41'], 'en'), 'chest forty one');
    assert.equal(captionOf(['fr.saadhe', 'n.17'], 'hi'), 'साढ़े सत्रह');
  });
});

describe('"Read sizes back" setting', () => {
  test('is on unless the phone stored "off"', async () => {
    const { readBackOn } = await import('../../src/core/speakplan.js');
    assert.equal(readBackOn(null), true);
    assert.equal(readBackOn('on'), true);
    assert.equal(readBackOn(''), true);
    assert.equal(readBackOn('off'), false);
  });
  test('off queues no clips at all; on passes them through unchanged', async () => {
    const { clipsToSay } = await import('../../src/core/speakplan.js');
    const names = speakField('chest', 40, { lang: 'en' });
    assert.ok(names.length > 0);
    assert.deepEqual(clipsToSay(names, true), names);
    assert.deepEqual(clipsToSay(names, false), []);
    assert.deepEqual(clipsToSay(speakPhrase('saved'), false), []);
    assert.deepEqual(clipsToSay(undefined, true), []);
  });
});
