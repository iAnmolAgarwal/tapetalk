import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
};

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

// Resolves a URL path under root, or null if it escapes root.
function resolveUnder(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const full = normalize(join(root, decoded));
  return full === root || full.startsWith(root + sep) ? full : null;
}

export function createStatic({ publicDir, coreDir }) {
  async function send(res, file, method) {
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': type.startsWith('text/html') ? 'no-cache, no-store, must-revalidate' : 'no-cache',
    });
    res.end(method === 'HEAD' ? undefined : data);
  }

  // Returns true when a response was sent.
  return async function serve(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;

    let file = null;
    if (/^\/card\/[^/]+$/.test(pathname)) {
      const card = join(publicDir, 'card.html');
      file = (await isFile(card)) ? card : join(publicDir, 'index.html');
    } else if (pathname.startsWith('/core/')) {
      file = resolveUnder(coreDir, pathname.slice('/core/'.length));
    } else {
      file = resolveUnder(publicDir, pathname === '/' ? '/index.html' : pathname);
    }

    if (!file || !(await isFile(file))) return false;
    await send(res, file, req.method);
    return true;
  };
}
