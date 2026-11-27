// Audio worklet: microphone samples in, 100 ms chunks of 16 kHz 16-bit PCM out to the page.
import { PcmChunker } from '/core/pcm.js';

class PcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    // sampleRate is the context's own rate; 16000 when the browser honours the request.
    this.chunker = new PcmChunker({ inRate: sampleRate, outRate: 16000, chunkMs: 100 });
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    // No input while the source is starting: keep time with silence so the socket stays fed.
    const samples = channel && channel.length ? channel : new Float32Array(128);
    for (const chunk of this.chunker.push(samples)) this.port.postMessage(chunk.buffer, [chunk.buffer]);
    return true;
  }
}

registerProcessor('pcm-tap', PcmTap);
