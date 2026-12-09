/**
 * PCM Recorder AudioWorkletProcessor
 *
 * GitLab #1311 Phase-D4-B1 (2026-05-11): ScriptProcessorNode → AudioWorklet 마이그레이션.
 *
 * Buffers mono Float32 samples into fixed-size chunks (matching the server's
 * expected payload size) and posts each completed chunk back to the main thread
 * via `port.postMessage` so that CanvasSTTWebSocketProvider can forward it
 * over WebSocket to the STT server.
 *
 * Runs in the AudioWorklet global scope — no DOM, no main-thread APIs.
 * Plain JS so the file can be loaded directly by `audioWorklet.addModule`
 * without a TS build step.
 *
 * Options (passed via `processorOptions`):
 *   bufferSize: number   — samples per chunk (default 4096, matches server demo)
 */

/* eslint-disable no-undef -- AudioWorkletGlobalScope: AudioWorkletProcessor / registerProcessor */
class PCMRecorderProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const bufferSize = options?.processorOptions?.bufferSize ?? 4096;
    this._buffer = new Float32Array(bufferSize);
    this._index = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    for (let i = 0; i < channel.length; i++) {
      this._buffer[this._index++] = channel[i];
      if (this._index === this._buffer.length) {
        const out = new Float32Array(this._buffer);
        this.port.postMessage(out.buffer, [out.buffer]);
        this._index = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-recorder', PCMRecorderProcessor);
