import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { openDb } from './db.js';
import { matchRoute } from './routes.js';
import { createStatic } from './static.js';
import { HttpError } from './validate.js';
import { handleTranscribe, handleSpeechToken, createTranscribeState } from './transcribe.js';

const MAX_BODY = 100 * 1024;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 3000,
    dataDir: resolve(env.DATA_DIR || './data'),
    shopName: env.SHOP_NAME || 'Tape Talk Tailors',
    elevenLabsKey: env.ELEVENLABS_API_KEY || '',
    elevenLabsBaseUrl: env.ELEVENLABS_BASE_URL || '',
    elevenLabsRealtimeModel: env.ELEVENLABS_REALTIME_MODEL || '',
    transcribeDailyLimit: Number(env.TRANSCRIBE_DAILY_LIMIT) > 0 ? Number(env.TRANSCRIBE_DAILY_LIMIT) : 2000,
  };
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'Body too large (limit 100 KB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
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

function sendJson(res, status, payload) {
  const data = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
  });
  res.end(data);
}

export function createApp(config = loadConfig()) {
  const store = openDb(config.dataDir);
  const serveStatic = createStatic({
    publicDir: join(root, 'public'),
    coreDir: join(root, 'src', 'core'),
  });

  const transcribeState = createTranscribeState();

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const route = url.pathname.startsWith('/api/') ? matchRoute(req.method, url.pathname) : null;

      if (url.pathname === '/api/transcribe') {
        if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
        const [status, payload] = await handleTranscribe(req, url, config, transcribeState);
        return sendJson(res, status, payload);
      }

      if (url.pathname === '/api/speech-token') {
        if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
        const [status, payload] = await handleSpeechToken(req, url, config, transcribeState);
        return sendJson(res, status, payload);
      }

      if (url.pathname.startsWith('/api/')) {
        if (!route) throw new HttpError(404, 'Not found');
        if (route.methodNotAllowed) throw new HttpError(405, 'Method not allowed');
        const body = req.method === 'POST' || req.method === 'PUT' ? await readBody(req) : undefined;
        const [status, payload] = route.handler({
          params: route.params, query: url.searchParams, body, store, config,
        });
        return sendJson(res, status, payload);
      }

      if (await serveStatic(req, res, url.pathname)) return;
      throw new HttpError(404, 'Not found');
    } catch (err) {
      if (!(err instanceof HttpError)) console.error(err);
      if (res.headersSent) return res.destroy();
      sendJson(res, err.status ?? 500, { error: err.status ? err.message : 'Internal server error' });
    }
  });

  server.on('close', () => store.close());
  return { server, store, config };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server, config } = createApp();
  server.listen(config.port, '0.0.0.0', () => {
    console.log(`Tape Talk listening on port ${config.port}, data in ${config.dataDir}`);
  });
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
}
