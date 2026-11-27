/**
 * Microphone samples to 16-bit PCM chunks for the realtime speech socket.
 * Used inside the page's audio worklet; pure, so it is tested in Node.
 */

/** Float samples in -1..1 to 16-bit little-endian PCM. */
export function toPcm16(samples) {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] || 0));
    out[i] = Math.round(s * 0x7fff);
  }
  return out;
}

/**
 * Collects samples at `inRate`, resamples them to `outRate` and hands back
 * whole chunks of `chunkMs` milliseconds (100 ms at 16 kHz = 1600 samples).
 * Downsampling averages the input samples that fall in each output sample.
 */
export class PcmChunker {
  constructor({ inRate, outRate = 16000, chunkMs = 100 } = {}) {
    this.ratio = inRate / outRate;
    this.size = Math.round((outRate * chunkMs) / 1000);
    this.buf = new Float32Array(this.size);
    this.fill = 0;
    this.pos = 0; // input position of the next output sample, relative to the pending input
    this.pending = new Float32Array(0);
  }

  /** Add input samples; returns finished chunks as Int16Array. */
  push(input) {
    const chunks = [];
    let data = input;
    if (this.pending.length) {
      data = new Float32Array(this.pending.length + input.length);
      data.set(this.pending);
      data.set(input, this.pending.length);
    }
    let i = this.pos;
    while (i + this.ratio <= data.length) {
      let v;
      if (this.ratio === 1) v = data[i];
      else {
        const from = Math.floor(i);
        const to = Math.max(from + 1, Math.floor(i + this.ratio));
        let sum = 0;
        for (let k = from; k < to; k++) sum += data[k];
        v = sum / (to - from);
      }
      this.buf[this.fill++] = v;
      if (this.fill === this.size) {
        chunks.push(toPcm16(this.buf));
        this.fill = 0;
      }
      i += this.ratio;
    }
    const keep = Math.floor(i);
    this.pending = data.slice(keep);
    this.pos = i - keep;
    return chunks;
  }
}

/** Bytes to base64, in the browser and in Node. */
export function base64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return globalThis.btoa(s);
}
