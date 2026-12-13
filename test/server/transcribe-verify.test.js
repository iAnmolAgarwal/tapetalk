// POST /api/transcribe?verify=1: the second listen for a finished Hindi sentence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { handleTranscribe, createTranscribeState } from '../../src/server/transcribe.js';

const audio = Buffer.alloc(3200, 1);
const req = () => Object.assign(Readable.from([audio]), { headers: { 'content-type': 'audio/wav', 'content-length': String(audio.length) } });
const url = (q) => new URL(`http://x/api/transcribe?${q}`);
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body, arrayBuffer: async () => new ArrayBuffer(0) });

test('verify=1 asks the model that keeps number words', async () => {
  const seen = [];
  const transcribeFetch = async (u, init) => { seen.push({ u: String(u), model: init.body.get('model_id') }); return reply(200, { text: ' सीना साढ़े चालीस ' }); };
  const [status, body] = await handleTranscribe(req(), url('lang=hi&verify=1'), { elevenLabsKey: 'k', transcribeFetch }, createTranscribeState());
  assert.equal(status, 200);
  assert.deepEqual(body, { text: 'सीना साढ़े चालीस', engine: 'elevenlabs' });
  assert.equal(seen[0].model, 'scribe_v2');
});

test('without verify the usual model is used', async () => {
  let model;
  const transcribeFetch = async (_u, init) => { model = init.body.get('model_id'); return reply(200, { text: 'chest 40' }); };
  await handleTranscribe(req(), url('lang=en'), { elevenLabsKey: 'k', transcribeFetch }, createTranscribeState());
  assert.equal(model, 'scribe_v3');
});

test('verify falls back to the second listener when the first fails', async () => {
  const calls = [];
  const transcribeFetch = async (u, init) => {
    calls.push(String(u));
    if (calls.length === 1) return reply(500, {});
    assert.equal(init.headers.authorization, 'Bearer o');
    assert.equal(init.body.get('language'), 'hi');
    return reply(200, { text: 'कमर साढ़े बत्तीस' });
  };
  const [status, body] = await handleTranscribe(req(), url('lang=hi&verify=1'), { elevenLabsKey: 'k', openaiKey: 'o', transcribeFetch }, createTranscribeState());
  assert.equal(status, 200);
  assert.deepEqual(body, { text: 'कमर साढ़े बत्तीस', engine: 'openai' });
  assert.equal(calls.length, 2);
});

test('verify with no second key reports the first failure', async () => {
  const transcribeFetch = async () => reply(500, {});
  await assert.rejects(
    handleTranscribe(req(), url('lang=hi&verify=1'), { elevenLabsKey: 'k', transcribeFetch }, createTranscribeState()),
    /Speech service error \(500\)/,
  );
});

test('a plain upload never uses the second listener', async () => {
  let n = 0;
  const transcribeFetch = async () => { n += 1; return reply(500, {}); };
  await assert.rejects(handleTranscribe(req(), url('lang=hi'), { elevenLabsKey: 'k', openaiKey: 'o', transcribeFetch }, createTranscribeState()));
  assert.equal(n, 1);
});
