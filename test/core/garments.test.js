import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, GARMENTS, GARMENT_FAMILY, resolveField, fieldRange, cardRows, fieldLabelFor } from '../../src/core/garments.js';

const FIELD_IDS = [
  'chest', 'waist', 'hip', 'shoulder', 'sleeve', 'length', 'neck', 'bicep', 'cuff', 'thigh', 'knee',
  'bottom', 'inseam', 'rise', 'armhole', 'bust', 'underbust', 'frontNeckDepth', 'backNeckDepth',
];

test('all contract fields exist with labels, synonyms and a range', () => {
  assert.deepEqual(Object.keys(FIELDS).sort(), [...FIELD_IDS].sort());
  for (const f of Object.values(FIELDS)) {
    assert.ok(f.label.en && f.label.hi, f.id);
    assert.ok(f.synonyms.length > 0, f.id);
    assert.ok(f.range[0] > 0 && f.range[0] < f.range[1], f.id);
  }
});

test('all contract garments exist and use known fields', () => {
  assert.deepEqual(Object.keys(GARMENTS).sort(), ['blouse', 'kameez', 'kurta', 'pant', 'salwar', 'sherwani', 'shirt', 'waistcoat']);
  for (const g of Object.values(GARMENTS)) {
    assert.equal(g.id, Object.keys(GARMENTS).find((k) => GARMENTS[k] === g));
    assert.ok(g.label.en && g.label.hi && g.synonyms.length, g.id);
    for (const f of [...g.fields, ...g.extras]) assert.ok(FIELDS[f], `${g.id}.${f}`);
    for (const f of g.extras) assert.ok(!g.fields.includes(f), `${g.id} extra ${f} is also a standard row`);
  }
});

test('every field is used by at least one garment', () => {
  const used = new Set(Object.values(GARMENTS).flatMap((g) => [...g.fields, ...g.extras]));
  for (const id of FIELD_IDS) assert.ok(used.has(id), id);
});

test('shirt and kurta standard rows follow the demo order; the shirt adds its cuff', () => {
  const six = ['chest', 'waist', 'shoulder', 'sleeve', 'length', 'neck'];
  assert.deepEqual(GARMENTS.shirt.fields, [...six, 'cuff']);
  assert.deepEqual(GARMENTS.kurta.fields, six);
  assert.deepEqual(cardRows('shirt'), [...six, 'cuff', 'hip', 'bicep', 'armhole']);
  assert.deepEqual(cardRows('saree'), []);
});

test('tables are frozen', () => {
  assert.ok(Object.isFrozen(FIELDS) && Object.isFrozen(GARMENTS.shirt.fields));
});

test('resolveField maps chest and bust by garment', () => {
  assert.equal(resolveField('chest', 'blouse'), 'bust');
  assert.equal(resolveField('bust', 'shirt'), 'chest');
  assert.equal(resolveField('chest', 'shirt'), 'chest');
  assert.equal(resolveField('chest', null), 'chest');
  assert.equal(resolveField('neck', 'pant'), 'neck');
});

test('fieldRange converts to centimetres', () => {
  assert.deepEqual(fieldRange('chest', 'in'), [20, 60]);
  assert.deepEqual(fieldRange('chest', 'cm'), [50.8, 152.4]);
  assert.equal(fieldRange('elbow'), null);
});

test('the shirt calls its neck row the collar; other garments keep the field name', () => {
  assert.deepEqual(fieldLabelFor('shirt', 'neck'), { en: 'Collar', hi: 'कॉलर' });
  assert.deepEqual(fieldLabelFor('kurta', 'neck'), FIELDS.neck.label);
  assert.deepEqual(fieldLabelFor('shirt', 'nothing'), { en: 'nothing', hi: 'nothing' });
});

test('sherwani and waistcoat: rows, and a waistcoat is its own item next to a shirt', () => {
  assert.deepEqual(GARMENTS.sherwani.fields, ['chest', 'waist', 'hip', 'shoulder', 'sleeve', 'length', 'neck']);
  assert.deepEqual(GARMENTS.waistcoat.fields, ['chest', 'waist', 'hip', 'shoulder', 'length', 'neck']);
  assert.notEqual(GARMENT_FAMILY.waistcoat, GARMENT_FAMILY.shirt);
  assert.equal(GARMENT_FAMILY.sherwani, GARMENT_FAMILY.kurta);
});
