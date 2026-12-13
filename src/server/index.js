import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { openDb } from './db.js';
import { createVault } from './vault.js';
import { createPhotos } from './photos.js';
import { createLimiter, createSessions } from './auth.js';
import { createCards } from './cards.js';
import { createCommunity } from './community.js';
import { createLinks, TOKEN_RE } from './links.js';
import { createMessages } from './messages.js';
import { createCustomerLinks } from './customer-links.js';
import { createCustomerSessions } from './customer-auth.js';
import { doorFor, pageFor, parseHosts } from './doors.js';
import { createShops } from './shops.js';
import { createForms } from './forms.js';
import { createCodes } from './codes.js';
import { createCodeSender } from './code-sender.js';
import { matchRoute } from './routes.js';
import { createStatic } from './static.js';
import { HttpError } from './validate.js';
import { handleTranscribe, handleSpeechToken, createTranscribeState } from './transcribe.js';
import { agentSettings, createAgent, VOICE_LIMITS } from './agent.js';
import { createTts } from './tts.js';

const MAX_BODY = 100 * 1024;
// Speech requests one shop may make per day once the speech routes need a session.
export const SPEECH_DAILY_PER_SHOP = 3000;
const HOUR = 60 * 60 * 1000;

const isOff = (v) => ['0', 'off', 'false', 'no'].includes(String(v ?? '').trim().toLowerCase());
const isOn = (v) => ['1', 'on', 'true', 'yes'].includes(String(v ?? '').trim().toLowerCase());
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 3000,
    dataDir: resolve(env.DATA_DIR || './data'),
    shopName: env.SHOP_NAME || 'tapetalk',
    elevenLabsKey: env.ELEVENLABS_API_KEY || '',
    openaiKey: env.OPENAI_API_KEY || '',
    elevenLabsBaseUrl: env.ELEVENLABS_BASE_URL || '',
    elevenLabsRealtimeModel: env.ELEVENLABS_REALTIME_MODEL || '',
    transcribeDailyLimit: Number(env.TRANSCRIBE_DAILY_LIMIT) > 0 ? Number(env.TRANSCRIBE_DAILY_LIMIT) : 20000,
    // Encryption key for card bodies and phone numbers. Empty: made once in the data folder.
    dataKey: env.DATA_KEY || '',
    // The public https address (e.g. a Tailscale Funnel); cookies get Secure when it is used.
    publicUrl: env.PUBLIC_URL || '',
    // LEGACY SWITCH, three ways:
    //   unset (default): the Round 2 open routes /api/orders*, /api/customers/* and the
    //     /card/:id page are gone (404); the speech routes still need no sign-in (the
    //     sign-up screens use the mic before a shop exists).
    //   on: those open routes and the card page answer as in Round 2.
    //   off: open routes gone, and /api/speech-token and /api/transcribe need a shop
    //     session, with a daily cap per shop.
    legacyOpenRoutes: isOn(env.LEGACY_OPEN_ROUTES),
    openSpeech: !isOff(env.LEGACY_OPEN_ROUTES),
    // The plain /demo page (makes a demo shop with one tap). Off unless DEMO_PAGE=1.
    demoPage: isOn(env.DEMO_PAGE),
    // WhatsApp bot keys (slice 5). Only whether they are set matters in this slice.
    whatsappEnabled: Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID),
    // What a hand-sent receipt link may do: "full" (rate, keep sizes) or "view" (order and
    // payment only; a rating is stored but not counted). Default: full with no WhatsApp
    // keys (nothing can verify anyone, and pages say so), view with keys.
    manualLinks: manualLinksMode(env.MANUAL_LINKS, Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID)),
    // How sign-in codes are delivered: "none" (default, no service: the screen shows the
    // code and says so), "whatsapp" or "sms" (stubs until their keys and code exist).
    codeProvider: (env.CODE_PROVIDER || 'none').trim().toLowerCase(),
    whatsappToken: env.WHATSAPP_TOKEN || '',
    whatsappPhoneId: env.WHATSAPP_PHONE_ID || '',
    smsApiKey: env.SMS_API_KEY || '',
    // Phone-side trace lines into the server log, for testing on a real phone.
    clientLog: env.CLIENT_LOG === '1',
    // Host names that open the customer app at "/" (comma-separated). Every other host opens
    // the tailor app at "/"; see src/server/doors.js.
    customerHosts: parseHosts(env.CUSTOMER_HOST),
    // The voice agent (src/server/agent.js): AGENT_PROVIDER, AGENT_MODEL, VOICE_AGENT=off and
    // the model keys. With no key it is off. Spoken replies use ELEVENLABS_API_KEY and TTS_VOICE_ID.
    agent: agentSettings(env),
    ttsVoiceId: env.TTS_VOICE_ID || '',
  };
}

export function manualLinksMode(value, whatsappEnabled) {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === 'full' || v === 'view') return v;
  return whatsappEnabled ? 'view' : 'full';
}

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return; // keep reading (and dropping) so the 413 reaches the caller
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(new HttpError(413, `Body too large (limit ${Math.round(limit / 1024)} KB)`));
      if (size === 0) return resolveBody(undefined);
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'Body is not valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload, headers = {}) {
  const data = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(data);
}

// Pages this router serves itself (static.js maps only file paths).
const PAGES = { '/demo': 'demo.html' };
// The two apps' pages, and the customer page behind a receipt link (/r/<token>; the page
// reads the token from its own address).
const TAILOR_PAGE = 'index.html';
const CUSTOMER_PAGE = join('customer', 'index.html');
const TOKEN_PAGE = /^\/r\/([^/]+)\/?$/; // a trailing slash (added by some apps) is the same link
// The two home-screen manifests. start_url and scope follow the door the page was opened on.
const MANIFESTS = { '/manifest.webmanifest': 'tailor', '/customer.webmanifest': 'customer' };

// Customer pages load only their own files: no third-party request is possible. (Links out,
// such as upi://, tel:, wa.me and Google Maps, are plain navigations.)
const CUSTOMER_CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' wss:; "
  + "media-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// A /r/ address that cannot be a receipt link gets a friendly page, not JSON: customers
// open these from WhatsApp. The page is self-contained (its only style is inline).
const BAD_LINK_PAGE = /^\/r(\/.*)?$/;
const BAD_LINK_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

async function sendPage(res, file, method, extra = {}, status = 200) {
  const data = await readFile(file);
  res.writeHead(status, {
    ...extra,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex',
  });
  res.end(method === 'HEAD' ? undefined : data);
}

// A manifest with start_url and scope for the door it is read on: on the customer host the
// customer app is at "/" and the tailor app at "/shop"; elsewhere the tailor app is at "/"
// and the customer app at "/me".
async function sendManifest(res, which, door, method) {
  const file = which === 'tailor' ? 'manifest.webmanifest' : 'customer.webmanifest';
  const m = JSON.parse(await readFile(join(root, 'public', file), 'utf8'));
  if (which === 'tailor' && door === 'customer') Object.assign(m, { start_url: '/shop', scope: '/shop' });
  if (which === 'customer') Object.assign(m, door === 'customer' ? { start_url: '/', scope: '/' } : { start_url: '/me', scope: '/me' });
  const data = Buffer.from(JSON.stringify(m, null, 2));
  res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Content-Length': data.length, 'Cache-Control': 'no-cache' });
  res.end(method === 'HEAD' ? undefined : data);
}

/** Per-shop daily counter for the speech routes (memory only). */
function createSpeechCaps(now) {
  let day = '';
  let counts = new Map();
  return (shopId) => {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      counts = new Map();
    }
    const n = counts.get(shopId) ?? 0;
    if (n >= SPEECH_DAILY_PER_SHOP) throw new HttpError(429, 'Daily speech limit for this shop reached');
    counts.set(shopId, n + 1);
  };
}

export function createApp(config = loadConfig()) {
  // Speech is open unless asked otherwise; a caller that sets only legacyOpenRoutes gets the
  // same answer for speech (the switch's "on" and "off").
  const openSpeech = config.openSpeech ?? config.legacyOpenRoutes ?? true;
  config = { dataKey: '', publicUrl: '', legacyOpenRoutes: false, whatsappEnabled: false, demoPage: false, ...config, openSpeech };
  config.manualLinks = manualLinksMode(config.manualLinks, config.whatsappEnabled);
  const now = config.now ?? Date.now; // tests may pass a clock
  const store = openDb(config.dataDir);
  const vault = createVault({ dataDir: config.dataDir, dataKey: config.dataKey });
  const community = createCommunity(store.db, vault);
  const cards = createCards(store.db, vault, now, { community });
  const links = createLinks(store.db, vault, now);
  const shops = createShops(store.db, vault, cards, now);
  const app = {
    db: store.db,
    vault,
    cards,
    community,
    links,
    shops,
    sessions: createSessions(store.db, now),
    limiter: createLimiter(config.limits, now),
    // config.codeSender (tests) or config.codeProvider picks the delivery; config.codeLimits
    // may change the per-phone request limit in tests.
    codes: createCodes({ vault, now, sender: createCodeSender(config), limits: config.codeLimits }),
    // config.bot: the WhatsApp sender (slice 5). Absent: every message is manual.
    messages: createMessages({ db: store.db, vault, cards, shops, links, now, bot: config.bot ?? null }),
    photos: createPhotos({ dataDir: config.dataDir, vault }),
    customerLinks: createCustomerLinks({ db: store.db, links, cards, shops, community, config, now }),
    customerSessions: createCustomerSessions(store.db, vault, now),
  };
  // English and Hindi display forms of names, places and notes (forms.js). Off with no model key.
  app.forms = createForms(store.db, vault, {
    settings: config.agent ?? {}, fetch: config.formsFetch, now, log: (line) => console.log(line),
  });
  // Existing rows get their forms in the background, a little after start. Safe to run again.
  if (app.forms.on && config.formsBackfill !== false) {
    setTimeout(async () => {
      const t0 = Date.now();
      const n = app.forms.backfill({ cards });
      await app.forms.idle();
      const st = app.forms.stats;
      console.log(`forms: backfill looked at ${n} strings, made ${st.made}, failed ${st.failed}, ${st.calls} model calls, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }, 1500).unref();
  }
  // Ratings from before the three-part rating: copied into order_ratings once.
  if (!store.db.prepare("SELECT 1 FROM kv WHERE key = 'ratings_backfilled'").get()) {
    community.backfillRatings(() => cards.all());
    store.db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('ratings_backfilled', '1')").run();
  }
  const customerHosts = config.customerHosts ?? parseHosts('');
  const speechCap = createSpeechCaps(now);
  const voiceLimiter = createLimiter({ ...VOICE_LIMITS, ...config.voiceLimits }, now);
  const housekeeping = () => {
    app.shops.removeExpired();
    app.sessions.purgeExpired();
    app.customerSessions.purgeExpired();
    app.limiter.sweep();
    app.codes.sweep();
    voiceLimiter.sweep();
  };
  housekeeping();
  const timer = setInterval(housekeeping, HOUR);
  timer.unref();

  // With the legacy switch off, speech needs a signed-in shop and counts against its cap.
  const speechGate = (req) => {
    if (config.openSpeech) return;
    const shop = app.sessions.shopFor(req);
    if (!shop) throw new HttpError(401, 'Sign in first');
    speechCap(shop.id);
  };
  const serveStatic = createStatic({
    publicDir: join(root, 'public'),
    coreDir: join(root, 'src', 'core'),
  });

  const transcribeState = createTranscribeState();

  // Voice agent and spoken replies. Entry screens (before sign-in) answer without a session
  // under a tight per-network limit; the rest follow the speech rules above.
  const voiceGate = (req, appName) => {
    if (appName === 'customer') {
      if (!config.openSpeech && !app.customerSessions.customerFor(req)) throw new HttpError(401, 'Sign in first');
      return;
    }
    speechGate(req);
  };
  const agent = createAgent({ settings: config.agent, fetch: config.agentFetch, now, limiter: voiceLimiter, gate: voiceGate });
  const tts = createTts({
    key: config.elevenLabsKey, voiceId: config.ttsVoiceId, baseUrl: config.ttsBaseUrl, fetch: config.ttsFetch, limiter: voiceLimiter,
    cacheDir: join(config.dataDir, 'tts-cache'), diskFiles: config.ttsDiskFiles,
    gate: (req) => { if (!config.openSpeech && !app.sessions.shopFor(req) && !app.customerSessions.customerFor(req)) throw new HttpError(401, 'Sign in first'); },
  });
  config.voiceAgent = agent.on;

  const server = createServer(async (req, res) => {
    try {
      let url;
      try {
        url = new URL(req.url, 'http://localhost');
      } catch {
        throw new HttpError(400, 'Bad address');
      }
      const route = url.pathname.startsWith('/api/')
        ? matchRoute(req.method, url.pathname, { legacy: config.legacyOpenRoutes })
        : null;

      if (url.pathname === '/api/transcribe') {
        if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
        speechGate(req);
        const [status, payload] = await handleTranscribe(req, url, config, transcribeState);
        return sendJson(res, status, payload);
      }

      // Phone-side trace lines into this log, for testing on a real phone. Off unless CLIENT_LOG=1.
      if (url.pathname === '/api/client-log' && config.clientLog && req.method === 'POST') {
        const line = String(await readBody(req, 2000) ?? '').replace(/[\r\n]+/g, ' ').slice(0, 600);
        console.log(`[phone ${new Date().toISOString().slice(11, 19)}] ${line}`);
        return sendJson(res, 200, { ok: true });
      }

      if (url.pathname === '/api/speech-token') {
        if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
        speechGate(req);
        const [status, payload] = await handleSpeechToken(req, url, config, transcribeState);
        return sendJson(res, status, payload);
      }

      // Always 200 with the agent's answer shape; see agent.js.
      if (url.pathname === '/api/agent') {
        if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
        const body = await readBody(req, 8 * 1024).catch(() => null);
        // Names and notes in the state go in the app's language (forms.js), for the spoken reply.
        if (body && typeof body === 'object' && body.state && app.forms.on) body.state = app.forms.localize(body.state, body.lang);
        return sendJson(res, 200, await agent.handle(req, body));
      }

      if (url.pathname === '/api/tts') {
        if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
        return await tts.handle(req, res, await readBody(req, 4 * 1024));
      }

      if (url.pathname.startsWith('/api/')) {
        if (!route) throw new HttpError(404, 'Not found');
        if (route.methodNotAllowed) throw new HttpError(405, 'Method not allowed');
        // Shop id only ever comes from the session cookie.
        const shop = route.shop ? app.sessions.shopFor(req) : null;
        if (route.shop && !shop) throw new HttpError(401, 'Sign in first');
        // A customer's own routes: the phone only ever comes from the tt_me session.
        const me = route.me ? app.customerSessions.customerFor(req) : null;
        if (route.me && !me) throw new HttpError(401, 'Sign in first');
        const body = req.method === 'POST' || req.method === 'PUT' ? await readBody(req, route.bodyLimit ?? MAX_BODY) : undefined;
        const [status, payload, headers] = await route.handler({
          params: route.params, query: url.searchParams, body, store, config, req, app, shop, me,
        });
        return sendJson(res, status, payload, headers);
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && PAGES[url.pathname] && config.demoPage) {
        return await sendPage(res, join(root, 'public', PAGES[url.pathname]), req.method);
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        const door = doorFor(req.headers.host, customerHosts);
        const m = TOKEN_PAGE.exec(url.pathname);
        // The page itself shows "not valid" for a bad token; only the shape is checked here.
        if (m && TOKEN_RE.test(m[1])) {
          return await sendPage(res, join(root, 'public', CUSTOMER_PAGE), req.method,
            { 'Content-Security-Policy': CUSTOMER_CSP, 'X-Tapetalk-Door': 'customer' });
        }
        if (BAD_LINK_PAGE.test(url.pathname)) {
          return await sendPage(res, join(root, 'public', 'link-invalid.html'), req.method, { 'Content-Security-Policy': BAD_LINK_CSP }, 404);
        }
        const page = pageFor(url.pathname, door);
        if (page === 'customer') {
          return await sendPage(res, join(root, 'public', CUSTOMER_PAGE), req.method,
            { 'Content-Security-Policy': CUSTOMER_CSP, 'X-Tapetalk-Door': 'customer' });
        }
        if (page === 'tailor') {
          return await sendPage(res, join(root, 'public', TAILOR_PAGE), req.method, { 'X-Tapetalk-Door': 'shop' });
        }
        if (MANIFESTS[url.pathname]) return await sendManifest(res, MANIFESTS[url.pathname], door, req.method);
      }
      // LEGACY: the open card page goes away with the switch.
      if (!config.legacyOpenRoutes && /^\/card\/[^/]+$/.test(url.pathname)) throw new HttpError(404, 'Not found');

      // The demo page's script and the old card page's files go with their pages.
      if (!config.demoPage && url.pathname === '/demo.js') throw new HttpError(404, 'Not found');
      if (!config.legacyOpenRoutes && ['/card.html', '/card-page.js', '/legacy.css'].includes(url.pathname)) throw new HttpError(404, 'Not found');
      if (await serveStatic(req, res, url.pathname)) return;
      throw new HttpError(404, 'Not found');
    } catch (err) {
      if (!(err instanceof HttpError)) console.error(err);
      if (res.headersSent) return res.destroy();
      const headers = err.retryAfter ? { 'Retry-After': String(err.retryAfter) } : {};
      const extra = err instanceof HttpError && err.extra ? err.extra : {};
      sendJson(res, err.status ?? 500, { error: err.status ? err.message : 'Internal server error', ...extra }, headers);
    }
  });

  server.on('close', () => {
    clearInterval(timer);
    store.close();
  });
  return { server, store, config, app };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server, config } = createApp();
  server.listen(config.port, '0.0.0.0', () => {
    console.log(`tapetalk listening on port ${config.port}, data in ${config.dataDir}`);
    if (config.legacyOpenRoutes) console.log('Legacy open routes are on (LEGACY_OPEN_ROUTES)');
    if (config.demoPage) console.log('The /demo page is on (DEMO_PAGE)');
  });
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
}
