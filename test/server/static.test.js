import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../src/server/index.js';

let app, base, dir;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tapetalk-'));
  app = createApp({ port: 0, dataDir: dir, shopName: 'Test Shop', elevenLabsKey: '' });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await new Promise((r) => app.server.close(r));
  rmSync(dir, { recursive: true, force: true });
});

test('root serves html with no-cache', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.match(res.headers.get('cache-control'), /no-cache/);
});

test('the old card page and its files are not served in a default run', async () => {
  for (const p of ['/card/1', '/card.html', '/card-page.js', '/legacy.css', '/demo', '/demo.js']) {
    assert.equal((await fetch(base + p)).status, 404, p);
  }
});

test('path traversal is refused', async () => {
  for (const p of ['/..%2f..%2fpackage.json', '/core/..%2f..%2f..%2fpackage.json', '/%2e%2e/package.json', '/core/%00']) {
    const res = await fetch(base + p);
    assert.ok(res.status === 404 || res.status === 400, `${p} gave ${res.status}`);
    const text = await res.text();
    assert.ok(!text.includes('"tapetalk"'), `${p} leaked a file`);
  }
});

test('unknown file is 404 JSON', async () => {
  const res = await fetch(base + '/nope.js');
  assert.equal(res.status, 404);
  assert.ok((await res.json()).error);
});
