import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toPcm16, PcmChunker, base64 } from '../../src/core/pcm.js';

describe('pcm', () => {
  test('float samples to 16-bit, clipped', () => {
    assert.deepEqual([...toPcm16(new Float32Array([0, 1, -1, 0.5, 2, -3, Number.NaN]))], [0, 32767, -32767, 16384, 32767, -32767, 0]);
  });

  test('16 kHz in: 100 ms chunks of 1600 samples, whatever the block size', () => {
    const c = new PcmChunker({ inRate: 16000 });
    let chunks = [];
    for (let i = 0; i < 50; i++) chunks = chunks.concat(c.push(new Float32Array(128).fill(0.25)));
    assert.equal(chunks.length, Math.floor((50 * 128) / 1600));
    assert.ok(chunks.every((ch) => ch.length === 1600 && ch.every((v) => v === 8192)));
  });

  test('48 kHz in: resampled to 16 kHz, a second of audio gives ten chunks', () => {
    const c = new PcmChunker({ inRate: 48000 });
    let chunks = [];
    for (let i = 0; i < 48000 / 128; i++) chunks = chunks.concat(c.push(new Float32Array(128).fill(-0.5)));
    assert.equal(chunks.length, 10);
    assert.ok(chunks[9].every((v) => v === -16383));
  });

  test('44.1 kHz in: no samples lost or invented over time', () => {
    const c = new PcmChunker({ inRate: 44100 });
    let n = 0;
    for (let i = 0; i < 3 * 44100 / 147; i++) for (const ch of c.push(new Float32Array(147))) n += ch.length;
    assert.ok(Math.abs(n - 3 * 16000) <= 1600, String(n));
  });

  test('base64 of the raw bytes', () => {
    const pcm = new Int16Array([1, -1]);
    assert.equal(base64(new Uint8Array(pcm.buffer)), Buffer.from(pcm.buffer).toString('base64'));
  });
});
