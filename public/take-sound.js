// Turns microphone sound into 16 kHz pieces for word listening (AI Auto Sync).
registerProcessor('take-sound', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = Math.max(1, Math.round(sampleRate / 16000));
    this.out = new Int16Array(1600);
    this.n = 0; this.sum = 0; this.count = 0;
  }
  process([input]) {
    for (const v of input[0] || []) {
      this.sum += v;
      if (++this.count < this.step) continue;
      this.out[this.n++] = Math.max(-1, Math.min(1, this.sum / this.step)) * 32767;
      this.sum = 0; this.count = 0;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.buffer, [this.out.buffer]);
        this.out = new Int16Array(1600);
        this.n = 0;
      }
    }
    return true;
  }
});
