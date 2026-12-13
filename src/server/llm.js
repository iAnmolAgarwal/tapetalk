// Language model clients for the voice agent: OpenAI, Anthropic and Gemini over raw fetch
// (the app has no npm packages). Each call sends one system prompt and one user message and
// returns the model's whole text reply. A timeout aborts the request.
//
// complete({ provider, model, key, system, user, timeoutMs, fetch }) -> Promise<string>
// Throws on timeout, a non-2xx answer or an empty reply; the caller turns that into the
// fallback answer.

export const DEFAULT_MODELS = {
  openai: 'gpt-5.4-mini',
  anthropic: 'claude-sonnet-5-5',
  gemini: 'gemini-2.5-flash',
};

const ANTHROPIC_VERSION = '2026-10-21';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function openaiRequest({ model, key, system, user }) {
  const body = {
    model,
    response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  };
  if (/^(gpt-5|gpt-6|o\d)/.test(model)) {
    body.reasoning_effort = 'none';
    body.max_completion_tokens = 300;
  } else {
    body.max_tokens = 300;
  }
  return {
    url: 'https://api.openai.com/v1/chat/completions',
    init: { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) },
    text: (j) => j.choices?.[0]?.message?.content ?? '',
  };
}

function anthropicRequest({ model, key, system, user, maxTokens }) {
  const body = {
    model,
    max_tokens: maxTokens || 400,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'low' },
  };
  // Thinking off for speed. Sonnet 5.5 refuses "disabled"; "between_tools" is its off mode.
  if (model.startsWith('claude-sonnet-5-5')) body.thinking = { type: 'between_tools' };
  else if (model.startsWith('claude-haiku-5-5')) body.thinking = { type: 'disabled' };
  return {
    url: 'https://api.anthropic.com/v1/messages',
    init: {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
    text: (j) => (j.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join(''),
  };
}

function geminiRequest({ model, key, system, user }) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 400, thinkingConfig: { thinkingBudget: 0 } },
  };
  return {
    url: `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`,
    init: { method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) },
    text: (j) => (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text || '').join(''),
  };
}

const BUILDERS = { openai: openaiRequest, anthropic: anthropicRequest, gemini: geminiRequest };

export async function complete({ provider, model, key, system, user, timeoutMs = 3000, maxTokens, fetch: fetchFn = globalThis.fetch }) {
  const build = BUILDERS[provider];
  if (!build) throw new Error(`unknown provider ${provider}`);
  const req = build({ model: model || DEFAULT_MODELS[provider], key, system, user, maxTokens });
  const ctl = new AbortController();
  let timer;
  // The race also covers a fetch that ignores the abort signal.
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort();
      reject(new Error('model timed out'));
    }, timeoutMs);
  });
  try {
    const res = await Promise.race([fetchFn(req.url, { ...req.init, signal: ctl.signal }), late]);
    if (!res.ok) {
      // Only the status: provider error bodies can echo request details.
      throw new Error(`model answered ${res.status}`);
    }
    const out = req.text(await Promise.race([res.json(), late]));
    if (!out) throw new Error('empty reply');
    return out;
  } finally {
    clearTimeout(timer);
  }
}
