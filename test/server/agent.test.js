import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agentSettings, createAgent, allowedFor, isPinStep, replyLang, checkActions, screenOf, WHITELIST, SYSTEM_PROMPT, parseReply,
} from '../../src/server/agent.js';
import { complete } from '../../src/server/llm.js';

const ON = { provider: 'anthropic', model: 'claude-sonnet-5-5', keys: { anthropic: 'test-a' }, fallback: null };

// A fake model: answers with `reply` (an object, or raw text) after `delay` ms, and records each call.
function fakeModel(reply, { delay = 0, status = 200, shape = 'anthropic' } = {}) {
  const calls = [];
  const fetch = (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    const text = typeof reply === 'string' ? reply : JSON.stringify(reply);
    const json = shape === 'openai' ? { choices: [{ message: { content: text } }] } : { content: [{ type: 'text', text }] };
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve({ ok: status < 300, status, json: async () => json }), delay);
      init.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('aborted')); });
    });
  };
  return { fetch, calls };
}

const measureBody = (transcript, extra = {}) => ({
  app: 'tailor', screen: 'measure', step: 1, lang: 'en', transcript,
  state: { garment: 'kurta', unit: 'in', filled: { chest: 40 } }, parser: { understood: false }, ...extra,
});

test('settings: Anthropic first, then OpenAI, then Gemini; off switch and overrides', () => {
  assert.equal(agentSettings({}).provider, null);
  assert.equal(agentSettings({ GEMINI_API_KEY: 'g' }).provider, 'gemini');
  assert.equal(agentSettings({ OPENAI_API_KEY: 'o', GEMINI_API_KEY: 'g' }).provider, 'openai');
  const both = agentSettings({ OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' });
  assert.equal(both.provider, 'anthropic');
  assert.equal(both.model, 'claude-sonnet-5-5');
  assert.equal(both.fallback, 'openai');
  assert.equal(agentSettings({ OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a', AGENT_PROVIDER: 'openai' }).model, 'gpt-5.4-mini');
  assert.equal(agentSettings({ OPENAI_API_KEY: 'o', AGENT_MODEL: 'gpt-x' }).model, 'gpt-x');
  assert.equal(agentSettings({ ANTHROPIC_API_KEY: 'a', VOICE_AGENT: 'off' }).provider, null);
  assert.equal(agentSettings({ ANTHROPIC_API_KEY: 'a', AGENT_PROVIDER: 'openai' }).provider, null, 'asked provider without a key is off');
});

test('valid JSON is applied', async () => {
  const m = fakeModel({ say: 'Length 40, shoulder 18.', actions: [
    { type: 'add_measurement', field: 'length', value: 40, unit: 'in' },
    { type: 'add_measurement', field: 'shoulder', value: 18 },
  ] });
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody('length is 40 shoulder 18'));
  assert.equal(r.source, 'llm');
  assert.equal(r.provider, 'anthropic');
  assert.equal(r.say, '', 'plain measurements: the app speaks its own line');
  assert.deepEqual(r.actions, [
    { type: 'add_measurement', field: 'length', value: 40, unit: 'in' },
    { type: 'add_measurement', field: 'shoulder', value: 18, unit: 'in' },
  ]);
  assert.equal(r.confirm, false);
  assert.equal(typeof r.ms, 'number');
  // The model saw the allowed list worked out on the server, not one sent by the client.
  const user = JSON.parse(m.calls[0].body.messages[0].content);
  assert.deepEqual(user.allowed, allowedFor('tailor', 'measure'));
  assert.equal(m.calls[0].body.system, SYSTEM_PROMPT);
  assert.deepEqual(m.calls[0].body.thinking, { type: 'between_tools' });
});

test('unknown and not-allowed actions are dropped; a client "allowed" list is ignored', async () => {
  const m = fakeModel({ say: 'ok', actions: [
    { type: 'drop_tables' }, { type: 'send_receipt' }, { type: 'add_measurement', field: 'chest', value: 41 },
  ] });
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody('chest 41', { allowed: ['send_receipt', 'drop_tables'] }));
  assert.deepEqual(r.actions.map((a) => a.type), ['add_measurement']);
});

test('bad field names are dropped; spoken field words map to field ids', () => {
  const ctx = { app: 'tailor', screen: 'measure', allowed: allowedFor('tailor', 'measure'), garment: 'kurta', unit: 'in' };
  const out = checkActions([
    { type: 'add_measurement', field: 'elbowness', value: 10 },
    { type: 'add_measurement', field: 'sleeves', value: 24 },
    { type: 'correct', field: 'lambai', value: 41 },
    { type: 'remove', field: 'nonsense' },
  ], ctx);
  assert.deepEqual(out, [
    { type: 'add_measurement', field: 'sleeve', value: 24, unit: 'in' },
    { type: 'correct', field: 'length', value: 41, unit: 'in' },
  ]);
});

test('numbers out of range, not finite or not numbers are dropped', () => {
  const ctx = { app: 'tailor', screen: 'measure', allowed: allowedFor('tailor', 'measure'), garment: 'kurta', unit: 'in' };
  const out = checkActions([
    { type: 'add_measurement', field: 'chest', value: 400 },
    { type: 'add_measurement', field: 'chest', value: -3 },
    { type: 'add_measurement', field: 'chest', value: null },
    { type: 'add_measurement', field: 'chest', value: 'forty' },
    { type: 'add_measurement', field: 'chest', value: Infinity },
    { type: 'add_measurement', field: 'chest', value: '40.5' },
    { type: 'add_measurement', field: 'chest', value: 102, unit: 'cm' },
  ], ctx);
  assert.deepEqual(out, [
    { type: 'add_measurement', field: 'chest', value: 40.5, unit: 'in' },
    { type: 'add_measurement', field: 'chest', value: 102, unit: 'cm' },
  ]);
  const wrap = { app: 'tailor', screen: 'wrap', allowed: allowedFor('tailor', 'wrap') };
  assert.deepEqual(checkActions([{ type: 'set_price', value: 0 }, { type: 'set_price', value: 1200 }, { type: 'set_date', date: '2026-02-31' }, { type: 'set_date', date: '2026-12-20' }], wrap),
    [{ type: 'set_price', value: 1200 }, { type: 'set_date', date: '2026-12-20' }]);
});

test('at most 6 actions and say at most 120 characters', async () => {
  const many = Array.from({ length: 9 }, () => ({ type: 'add_measurement', field: 'chest', value: 40 }));
  const m = fakeModel({ say: 'word '.repeat(60), actions: many });
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody('chest 40'));
  assert.equal(r.actions.length, 6);
  assert.ok(r.say.length <= 120);
});

test('malformed JSON gives the fallback', async () => {
  const m = fakeModel('{"say": "half');
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody('chest 40'));
  assert.equal(r.source, 'fallback');
  assert.deepEqual(r.actions, []);
  assert.equal(r.say, 'Sorry, please say that again.');
});

test('a slow model hits the timeout and gives the fallback', async () => {
  const m = fakeModel({ say: 'late', actions: [] }, { delay: 500 });
  const t0 = Date.now();
  const r = await createAgent({ settings: ON, fetch: m.fetch, timeoutMs: 60 }).handle(null, measureBody('लंबाई चालीस', { lang: 'hi' }));
  assert.ok(Date.now() - t0 < 400);
  assert.equal(r.source, 'fallback');
  assert.equal(r.lang, 'hi');
  assert.match(r.say, /[ऀ-ॿ]/);
  // An English app: the fallback is English even for a line written in Devanagari.
  const e = await createAgent({ settings: ON, fetch: m.fetch, timeoutMs: 60 }).handle(null, measureBody('लंबाई चालीस'));
  assert.equal(e.lang, 'en');
  assert.doesNotMatch(e.say, /[ऀ-ॿ]/);
});

test('a provider error fails over once to the second provider', async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(url);
    if (url.includes('anthropic')) return { ok: false, status: 529, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"say":"Chest 41.","actions":[{"type":"correct","field":"chest","value":41}]}' } }] }) };
  };
  const settings = { ...ON, keys: { anthropic: 'a', openai: 'o' }, fallback: 'openai' };
  const r = await createAgent({ settings, fetch }).handle(null, measureBody('no, chest 41'));
  assert.equal(r.source, 'llm');
  assert.equal(r.provider, 'openai');
  assert.deepEqual(r.actions, [{ type: 'correct', field: 'chest', value: 41, unit: 'in' }]);
  assert.equal(calls.length, 2);
  // Both failing: the fallback reply.
  const down = async () => ({ ok: false, status: 500, json: async () => ({}) });
  assert.equal((await createAgent({ settings, fetch: down }).handle(null, measureBody('x'))).source, 'fallback');
});

test('VOICE_AGENT=off or no key: off at once, no model call', async () => {
  const m = fakeModel({ say: 'x', actions: [] });
  for (const settings of [agentSettings({ ANTHROPIC_API_KEY: 'a', VOICE_AGENT: 'off' }), agentSettings({})]) {
    const r = await createAgent({ settings, fetch: m.fetch }).handle(null, measureBody('chest 40'));
    assert.deepEqual({ say: r.say, actions: r.actions, source: r.source }, { say: '', actions: [], source: 'off' });
  }
  assert.equal(m.calls.length, 0);
});

test('reply language is the app language: what was said never changes it', async () => {
  assert.equal(replyLang('लंबाई चालीस', 'en'), 'en');
  assert.equal(replyLang('naap lena hai', 'en'), 'en');
  assert.equal(replyLang('length forty', 'hi'), 'hi');
  assert.equal(replyLang('lambai chalis', 'en'), 'en');
  const m = fakeModel({ say: 'Okay, what is the length?', lang: 'hi', actions: [] });
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody('लंबाई चालीस', { lang: 'en' }));
  assert.equal(r.lang, 'en');
  assert.equal(r.say, 'Okay, what is the length?');
  assert.equal(JSON.parse(m.calls[0].body.messages[0].content).reply_lang, 'en');
  const h = fakeModel({ say: 'ठीक है, आपके ऑर्डर दिखाती हूँ।', actions: [{ type: 'navigate', to: 'orders' }] });
  const rh = await createAgent({ settings: ON, fetch: h.fetch }).handle(null, measureBody('show my orders', { lang: 'hi' }));
  assert.equal(rh.lang, 'hi');
  assert.equal(JSON.parse(h.calls[0].body.messages[0].content).reply_lang, 'hi');
  assert.match(SYSTEM_PROMPT, /in reply_lang/);
});

test('a reply in the wrong language is never spoken: one retry, else the fallback line', async () => {
  // English app, the model answers in Hindi twice: no Hindi is spoken.
  const bad = fakeModel({ say: 'ठीक है, लंबाई बताइए।', actions: [] });
  const r = await createAgent({ settings: ON, fetch: bad.fetch }).handle(null, measureBody('naap lena hai'));
  assert.equal(bad.calls.length, 2, 'retried once');
  assert.match(JSON.parse(bad.calls[1].body.messages[0].content).note, /English/);
  assert.equal(r.lang, 'en');
  assert.doesNotMatch(r.say, /[ऀ-ॿ]/);
  assert.equal(r.say, 'Sorry, please say that again.');
  // Hindi app, an English line with an action: the action stays, the line is dropped.
  const en = fakeModel({ say: 'Sure, here are your orders.', actions: [{ type: 'navigate', to: 'orders' }] });
  const rh = await createAgent({ settings: ON, fetch: en.fetch }).handle(null, measureBody('show my orders', { lang: 'hi' }));
  assert.equal(rh.lang, 'hi');
  assert.equal(rh.say, '');
  assert.deepEqual(rh.actions, [{ type: 'navigate', to: 'orders' }]);
  // Hindi with Latin names and brand words is still Hindi.
  const ok = fakeModel({ say: 'जी, Sharma Tailors को WhatsApp पर भेज दूँ?', actions: [] });
  const ro = await createAgent({ settings: ON, fetch: ok.fetch }).handle(null, measureBody('send it', { lang: 'hi' }));
  assert.equal(ok.calls.length, 1);
  assert.match(ro.say, /WhatsApp/);
  // A retry that comes back right is used.
  let n = 0;
  const flaky = (url, init) => {
    n += 1;
    const text = JSON.stringify(n === 1 ? { say: 'ठीक है', actions: [] } : { say: 'Okay, tell me the length.', actions: [] });
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text }] }) });
  };
  const rf = await createAgent({ settings: ON, fetch: flaky }).handle(null, measureBody('लंबाई'));
  assert.equal(rf.say, 'Okay, tell me the length.');
});

test('set_lang: the reply is in the new language and lang says so', async () => {
  const m = fakeModel({ say: 'Sure, I will speak English now.', actions: [{ type: 'set_lang', lang: 'en' }] });
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody('speak English', { lang: 'hi' }));
  assert.equal(r.lang, 'en');
  assert.equal(r.say, 'Sure, I will speak English now.');
  assert.equal(m.calls.length, 1);
  const h = fakeModel({ say: 'ठीक है, अब मैं हिंदी में बात करूँगी।', actions: [{ type: 'set_lang', lang: 'hi' }] });
  const rh = await createAgent({ settings: ON, fetch: h.fetch }).handle(null, measureBody('हिंदी में बात करो'));
  assert.equal(rh.lang, 'hi');
  assert.match(rh.say, /हिंदी/);
});

test('a PIN step never calls the model', async () => {
  const m = fakeModel({ say: 'x', actions: [{ type: 'set_field', field: 'pin', value: '123456' }] });
  const agent = createAgent({ settings: ON, fetch: m.fetch });
  for (const body of [
    { app: 'tailor', screen: 'p', transcript: 'ek do teen chaar paanch chhe' },
    { app: 'tailor', screen: 'c', step: 5, transcript: '1 2 3 4 5 6' },
    { app: 'tailor', screen: 's', step: 'pin', transcript: '1 2 3 4 5 6' },
    { app: 'tailor', screen: 'shop', step: 1, state: { field: 'pin' }, transcript: '1 2 3 4' },
  ]) {
    const r = await agent.handle(null, body);
    assert.equal(r.source, 'local');
    assert.deepEqual(r.actions, []);
  }
  assert.equal(m.calls.length, 0);
  assert.equal(isPinStep('tailor', 'c', 3, {}), false);
});

test('a PIN is never a field the model may set', () => {
  for (const screen of ['c', 's', 'shop']) {
    const ctx = { app: 'tailor', screen, allowed: allowedFor('tailor', screen) };
    assert.deepEqual(checkActions([{ type: 'set_field', field: 'pin', value: '123456' }], ctx), []);
  }
});

test('confirm is set for receipts, payment, sign out, calls and messaging status changes', async () => {
  const cases = [
    ['wrap', [{ type: 'send_receipt' }], true],
    ['wrap', [{ type: 'set_price', value: 900 }], false],
    ['orders', [{ type: 'set_status', status: 'ready' }], true],
    ['orders', [{ type: 'set_status', status: 'taken' }], false],
    ['shop', [{ type: 'sign_out' }], true],
  ];
  for (const [screen, actions, confirm] of cases) {
    const m = fakeModel({ say: 'ok?', actions });
    const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, { app: 'tailor', screen, transcript: 'x', lang: 'en' });
    assert.equal(r.actions.length, actions.length, `${screen} ${actions[0].type}`);
    assert.equal(r.confirm, confirm, `${screen} ${actions[0].type}`);
  }
  for (const [screen, a] of [['/me/orders', { type: 'pay' }], ['tailors', { type: 'call_tailor' }]]) {
    const m = fakeModel({ say: 'ok?', actions: [a] });
    const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, { app: 'customer', screen, transcript: 'x', lang: 'en' });
    assert.equal(r.confirm, true, a.type);
  }
});

test('whitelist: entry screens get no navigation, signed-in screens get the "any" actions', () => {
  assert.ok(!allowedFor('tailor', 'c').includes('navigate'));
  assert.ok(!allowedFor('tailor', 's').includes('start_measure'));
  assert.ok(allowedFor('tailor', 'home').includes('start_measure'));
  assert.ok(allowedFor('tailor', 'measure').includes('navigate'));
  assert.deepEqual(allowedFor('tailor', 'nowhere'), []);
  assert.ok(allowedFor('customer', '/me/sizes').includes('read_size'));
  assert.equal(screenOf('customer', '/me/orders/abc'), '/me/orders');
  assert.equal(screenOf('customer', 'welcome'), '/me');
  assert.ok(Object.keys(WHITELIST.tailor).includes('measure'));
});

test('navigate targets are checked per app', () => {
  const t = { app: 'tailor', screen: 'home', allowed: allowedFor('tailor', 'home') };
  assert.deepEqual(checkActions([{ type: 'navigate', to: 'orders' }, { type: 'navigate', to: '/etc' }], t), [{ type: 'navigate', to: 'orders' }]);
  const c = { app: 'customer', screen: '/me', allowed: allowedFor('customer', '/me') };
  assert.deepEqual(checkActions([{ type: 'navigate', to: '/me/sizes' }, { type: 'navigate', to: 'orders' }], c), [{ type: 'navigate', to: '/me/sizes' }]);
});

test('set_field values are checked: phone 10 digits, code digits', () => {
  const ctx = { app: 'tailor', screen: 'c', allowed: allowedFor('tailor', 'c') };
  assert.deepEqual(checkActions([
    { type: 'set_field', field: 'phone', value: '98765 43210' },
    { type: 'set_field', field: 'phone', value: '123' },
    { type: 'set_field', field: 'code', value: '482 913' },
    { type: 'set_field', field: 'name', value: 'Sharma Tailors' },
    { type: 'set_field', field: 'upiId', value: 'x@y' },
  ], ctx), [
    { type: 'set_field', field: 'phone', value: '9876543210' },
    { type: 'set_field', field: 'code', value: '482913' },
    { type: 'set_field', field: 'name', value: 'Sharma Tailors' },
  ]);
});

test('submit_step is dropped next to set_field (the form moves on by itself)', () => {
  const ctx = { app: 'tailor', screen: 'c', allowed: allowedFor('tailor', 'c') };
  assert.deepEqual(checkActions([{ type: 'set_field', field: 'area', value: 'Koramangala' }, { type: 'submit_step' }], ctx),
    [{ type: 'set_field', field: 'area', value: 'Koramangala' }]);
  assert.deepEqual(checkActions([{ type: 'submit_step' }], ctx), [{ type: 'submit_step' }]);
});

test('an action named with "action" instead of "type" is still checked and kept', () => {
  const ctx = { app: 'tailor', screen: 'measure', allowed: allowedFor('tailor', 'measure'), garment: 'kurta', unit: 'in' };
  assert.deepEqual(checkActions([{ action: 'add_measurement', field: 'length', value: 40 }, { action: 'sign_out' }], ctx),
    [{ type: 'add_measurement', field: 'length', value: 40, unit: 'in' }]);
});

test('parseReply reads fenced JSON and refuses non-objects', () => {
  assert.deepEqual(parseReply('```json\n{"say":"a","actions":[]}\n```'), { say: 'a', actions: [] });
  assert.throws(() => parseReply('no json here'));
  assert.throws(() => parseReply('[1,2]'));
});

test('llm.complete builds each provider request and never puts the key in the URL', async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url, init });
    const body = url.includes('openai') ? { choices: [{ message: { content: '{}' } }] }
      : url.includes('anthropic') ? { content: [{ type: 'text', text: '{}' }] }
        : { candidates: [{ content: { parts: [{ text: '{}' }] } }] };
    return { ok: true, status: 200, json: async () => body };
  };
  for (const provider of ['openai', 'anthropic', 'gemini']) {
    assert.equal(await complete({ provider, key: 'secret-key', system: 's', user: 'u', fetch }), '{}');
  }
  for (const s of seen) assert.ok(!s.url.includes('secret-key'));
  const openai = JSON.parse(seen[0].init.body);
  assert.equal(openai.model, 'gpt-5.4-mini');
  assert.equal(openai.reasoning_effort, 'none');
  assert.deepEqual(openai.response_format, { type: 'json_object' });
  const anthropic = JSON.parse(seen[1].init.body);
  assert.equal(anthropic.model, 'claude-sonnet-5-5');
  assert.equal(seen[1].init.headers['anthropic-version'], '2026-10-21');
  assert.equal(anthropic.temperature, undefined);
  await assert.rejects(complete({ provider: 'openai', key: 'k', system: 's', user: 'u', fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) }), /401/);
});

test('turn is echoed when it is a whole number, left out otherwise', async () => {
  const m = fakeModel({ say: 'Length 40.', actions: [{ type: 'add_measurement', field: 'length', value: 40 }] });
  const agent = createAgent({ settings: ON, fetch: m.fetch });
  assert.equal((await agent.handle(null, measureBody('length 40', { turn: 7 }))).turn, 7);
  assert.equal((await agent.handle(null, measureBody('length 40', { turn: 'x' }))).turn, undefined);
  assert.equal((await createAgent({ settings: agentSettings({}) }).handle(null, { turn: 3 })).turn, 3, 'off answers echo it too');
});

test('guided measuring: a bare number fills the asked field, a named one fills its own, and say stays empty', async () => {
  const asked = { garment: 'kurta', unit: 'in', asking: 'length', filled: {} };
  const bare = fakeModel({ say: 'Length 40.', actions: [{ type: 'add_measurement', value: 40 }] });
  const r = await createAgent({ settings: ON, fetch: bare.fetch }).handle(null, measureBody('चालीस', { state: asked }));
  assert.deepEqual(r.actions, [{ type: 'add_measurement', field: 'length', value: 40, unit: 'in' }]);
  assert.equal(r.say, '');
  const user = JSON.parse(bare.calls[0].body.messages[0].content);
  assert.match(user.asking, /length/);
  const named = fakeModel({ say: 'Shoulder 18.', actions: [{ type: 'add_measurement', field: 'shoulder', value: 18 }] });
  const r2 = await createAgent({ settings: ON, fetch: named.fetch }).handle(null, measureBody('shoulder 18', { state: asked }));
  assert.deepEqual(r2.actions, [{ type: 'add_measurement', field: 'shoulder', value: 18, unit: 'in' }]);
  assert.equal(r2.say, '');
  // Without an asked field a bare number has nowhere to go.
  const ctx = { app: 'tailor', screen: 'measure', allowed: allowedFor('tailor', 'measure'), garment: 'kurta', unit: 'in', askingField: null };
  assert.deepEqual(checkActions([{ type: 'add_measurement', value: 40 }], ctx), []);
});

test('skip_field and repeat_question on the Measure screen; refusals keep their say', async () => {
  const asked = { garment: 'kurta', unit: 'in', asking: 'neck' };
  const skip = fakeModel({ say: 'Skipping.', actions: [{ type: 'skip_field' }] });
  const r = await createAgent({ settings: ON, fetch: skip.fetch }).handle(null, measureBody('छोड़ो', { state: asked }));
  assert.deepEqual(r.actions, [{ type: 'skip_field', field: 'neck' }]);
  assert.equal(r.say, '');
  const again = fakeModel({ say: '', actions: [{ type: 'repeat_question' }] });
  assert.deepEqual((await createAgent({ settings: ON, fetch: again.fetch }).handle(null, measureBody('फिर से बोलो', { state: asked }))).actions, [{ type: 'repeat_question' }]);
  const no = fakeModel({ say: 'That is not a measurement. Say the neck size.', actions: [] });
  assert.equal((await createAgent({ settings: ON, fetch: no.fetch }).handle(null, measureBody('potato', { state: asked }))).say, 'That is not a measurement. Say the neck size.');
  // A mixed reply (a measurement and finishing) keeps its say.
  const mixed = fakeModel({ say: 'Kurta done.', actions: [{ type: 'add_measurement', field: 'neck', value: 15 }, { type: 'finish_garment' }] });
  assert.equal((await createAgent({ settings: ON, fetch: mixed.fetch }).handle(null, measureBody('neck 15, ho gaya', { state: asked }))).say, 'Kurta done.');
});

test('read_back is allowed on every tailor screen except the PIN lock', () => {
  for (const screen of Object.keys(WHITELIST.tailor).filter((s) => s !== 'any' && s !== 'p')) {
    assert.ok(allowedFor('tailor', screen).includes('read_back'), screen);
  }
  assert.ok(!allowedFor('customer', '/me').includes('read_back'));
});

test('{"ignore": true} is a silent answer: no say, no actions, never the "say that again" line', async () => {
  const m = fakeModel({ ignore: true });
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, {
    app: 'tailor', screen: 'home', transcript: 'Hello.', lang: 'en', turn: 4,
    history: [{ who: 'app', text: 'New measurement or orders?' }],
  });
  assert.deepEqual({ say: r.say, actions: r.actions, confirm: r.confirm, ignore: r.ignore, source: r.source, provider: r.provider, turn: r.turn },
    { say: '', actions: [], confirm: false, ignore: true, source: 'llm', provider: 'anthropic', turn: 4 });
  // Ignore wins even if the model also sent actions or a say.
  const both = fakeModel({ ignore: true, say: 'Shall I start?', actions: [{ type: 'navigate', to: 'orders' }] });
  const r2 = await createAgent({ settings: ON, fetch: both.fetch }).handle(null, { app: 'tailor', screen: 'home', transcript: 'hmm', lang: 'en' });
  assert.equal(r2.say, '');
  assert.deepEqual(r2.actions, []);
  // The model saw the history.
  assert.deepEqual(JSON.parse(m.calls[0].body.messages[0].content).history, [{ who: 'app', text: 'New measurement or orders?' }]);
  // A normal reply has no ignore field.
  const normal = fakeModel({ say: 'Opening orders.', actions: [{ type: 'navigate', to: 'orders' }] });
  assert.equal((await createAgent({ settings: ON, fetch: normal.fetch }).handle(null, { app: 'tailor', screen: 'home', transcript: 'orders', lang: 'en' })).ignore, undefined);
});

test('collect_balance: only on the order screen, bare, and it asks yes/no first', async () => {
  assert.ok(allowedFor('tailor', 'order').includes('collect_balance'));
  for (const s of ['home', 'orders', 'measure', 'wrap', 'shop']) assert.ok(!allowedFor('tailor', s).includes('collect_balance'), s);
  const ctx = { app: 'tailor', screen: 'order', allowed: allowedFor('tailor', 'order') };
  assert.deepEqual(checkActions([{ type: 'collect_balance', amount: 999999 }], ctx), [{ type: 'collect_balance' }]);
  const m = fakeModel({ say: 'Shall I note 1,700 rupees collected?', actions: [{ type: 'collect_balance' }] });
  const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, { app: 'tailor', screen: 'order', transcript: 'Ramesh paid the full balance', lang: 'en' });
  assert.deepEqual(r.actions, [{ type: 'collect_balance' }]);
  assert.equal(r.confirm, true);
});

test('the prompt asks for feminine first-person Hindi (the voice is a woman)', () => {
  assert.match(SYSTEM_PROMPT, /सकती हूँ/);
  assert.match(SYSTEM_PROMPT, /never masculine/);
});

test('the owner\'s repro: garment and size answers never change the reply language', async () => {
  // English app, Hindi or Hinglish answers: English replies (a Hindi say is dropped).
  for (const said of ['कुर्ता', 'kurta pajama', 'saadhe chaalis', 'चालीस']) {
    const m = fakeModel({ say: 'ठीक है।', actions: [{ type: 'set_garment', garment: 'kurta' }] });
    const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody(said));
    assert.equal(r.lang, 'en', said);
    assert.doesNotMatch(r.say, /[ऀ-ॿ]/, said);
    assert.equal(JSON.parse(m.calls[0].body.messages[0].content).reply_lang, 'en', said);
  }
  // Hindi app, English answers: Hindi replies.
  for (const said of ['shirt', 'forty', 'yes']) {
    const m = fakeModel({ say: 'Okay.', actions: [] });
    const r = await createAgent({ settings: ON, fetch: m.fetch }).handle(null, measureBody(said, { lang: 'hi' }));
    assert.equal(r.lang, 'hi', said);
    assert.match(r.say, /[ऀ-ॿ]/, said);
  }
});
