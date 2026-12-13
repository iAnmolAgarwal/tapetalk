import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, client, newShop } from './helpers.js';

const ON = { provider: 'anthropic', model: 'claude-sonnet-5-5', keys: { anthropic: 'test-a' }, fallback: null };
const modelSays = (reply) => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: JSON.stringify(reply) }] }) };
  };
  return { fetch, calls };
};
const SHAPE = ['say', 'lang', 'actions', 'confirm', 'source', 'ms'];

test('/api/agent: off by default, always 200 with the answer shape, config leaves voiceAgent out', async () => {
  const env = await startApp({});
  try {
    const c = client(env.base);
    const r = await c.post('/api/agent', { app: 'tailor', screen: 'home', transcript: 'orders dikhao' });
    assert.equal(r.status, 200);
    for (const k of SHAPE) assert.ok(k in r.body, k);
    assert.equal(r.body.source, 'off');
    assert.equal((await c.get('/api/config')).body.voiceAgent, undefined);
    // Not JSON at all: still 200.
    const bad = await fetch(env.base + '/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{nope' });
    assert.equal(bad.status, 200);
    assert.equal((await fetch(env.base + '/api/agent')).status, 405);
  } finally { await env.close(); }
});

test('/api/agent: answers through the model, and config says voiceAgent: true', async () => {
  const m = modelSays({ say: 'Orders.', actions: [{ type: 'navigate', to: 'orders' }] });
  const env = await startApp({ agent: ON, agentFetch: m.fetch });
  try {
    const c = client(env.base);
    assert.equal((await c.get('/api/config')).body.voiceAgent, true);
    const r = await c.post('/api/agent', { app: 'tailor', screen: 'home', step: 0, state: {}, transcript: 'orders dikhao', lang: 'en', parser: { understood: false } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.actions, [{ type: 'navigate', to: 'orders' }]);
    assert.equal(r.body.source, 'llm');
    assert.equal(r.body.provider, 'anthropic');
  } finally { await env.close(); }
});

test('/api/agent with speech behind sign-in: entry screens open, others need a session', async () => {
  const m = modelSays({ say: 'ok', actions: [] });
  const env = await startApp({ agent: ON, agentFetch: m.fetch, openSpeech: false });
  try {
    const anon = client(env.base);
    assert.equal((await anon.post('/api/agent', { app: 'tailor', screen: 'c', step: 1, transcript: 'Sharma Tailors' })).body.source, 'llm');
    assert.equal((await anon.post('/api/agent', { app: 'customer', screen: '/me/sign-in', transcript: 'mera number' })).body.source, 'llm');
    assert.equal((await anon.post('/api/agent', { app: 'tailor', screen: 'measure', transcript: 'chest 40' })).body.source, 'denied');
    assert.equal((await anon.post('/api/agent', { app: 'customer', screen: '/me/orders', transcript: 'pay' })).body.source, 'denied');
    const { c } = await newShop(env.base);
    assert.equal((await c.post('/api/agent', { app: 'tailor', screen: 'measure', transcript: 'chest 40' })).body.source, 'llm');
  } finally { await env.close(); }
});

test('/api/agent: entry screens have a tight per-network limit', async () => {
  const m = modelSays({ say: 'ok', actions: [] });
  const env = await startApp({ agent: ON, agentFetch: m.fetch, voiceLimits: { agentOpen: [2, 60_000] } });
  try {
    const c = client(env.base);
    const body = { app: 'tailor', screen: 'c', step: 1, transcript: 'Sharma Tailors' };
    assert.equal((await c.post('/api/agent', body)).body.source, 'llm');
    assert.equal((await c.post('/api/agent', body)).body.source, 'llm');
    const r = await c.post('/api/agent', body);
    assert.equal(r.status, 200);
    assert.equal(r.body.source, 'limited');
    assert.equal(m.calls.length, 2);
  } finally { await env.close(); }
});

test('/api/agent: a PIN step is answered locally with nothing sent anywhere', async () => {
  const m = modelSays({ say: 'x', actions: [] });
  const env = await startApp({ agent: ON, agentFetch: m.fetch });
  try {
    const r = await client(env.base).post('/api/agent', { app: 'tailor', screen: 'p', transcript: '4 8 2 9 1 3' });
    assert.equal(r.body.source, 'local');
    assert.equal(m.calls.length, 0);
  } finally { await env.close(); }
});
