// Live pitch shifter (two crossfaded delay taps). Runs on the audio thread.
class Shifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'semitones', defaultValue: 0, minValue: -24, maxValue: 24, automationRate: 'k-rate' },
      { name: 'vibDepth', defaultValue: 0, minValue: 0, maxValue: 12, automationRate: 'k-rate' },
      { name: 'vibRate', defaultValue: 5, minValue: 0, maxValue: 20, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.N = 16384;
    this.buf = new Float32Array(this.N);
    this.w = 0;
    this.p = 0;
    this.W = Math.round(sampleRate * 0.045);
    this.lfo = 0;
    this.cur = 0;
    this.mix = 0;
  }
  read(d) {
    let pos = this.w - d;
    while (pos < 0) pos += this.N;
    const i = Math.floor(pos), f = pos - i;
    const a = this.buf[i % this.N], b = this.buf[(i + 1) % this.N];
    return a + (b - a) * f;
  }
  process(inputs, outputs, params) {
    const inp = inputs[0] && inputs[0][0];
    const out = outputs[0];
    if (!out || !out[0]) return true;
    const o = out[0], n = o.length;
    const semi = params.semitones[0], vd = params.vibDepth[0], vr = params.vibRate[0];
    const want = (Math.abs(semi) > 0.01 || vd > 0) ? 1 : 0;
    for (let k = 0; k < n; k++) {
      const x = inp ? inp[k] : 0;
      this.buf[this.w] = x;
      let s = semi;
      if (vd > 0) {
        this.lfo += vr / sampleRate;
        if (this.lfo >= 1) this.lfo -= 1;
        s += vd * Math.sin(2 * Math.PI * this.lfo);
      }
      this.cur += (s - this.cur) * 0.002;
      this.mix += (want - this.mix) * 0.001;
      let y = x;
      if (this.mix > 0.0005) {
        const r = Math.pow(2, this.cur / 12);
        this.p += (1 - r) / this.W;
        this.p -= Math.floor(this.p);
        const p2 = (this.p + 0.5) % 1;
        const g1 = Math.sin(Math.PI * this.p) ** 2, g2 = Math.sin(Math.PI * p2) ** 2;
        const shifted = this.read(this.p * this.W) * g1 + this.read(p2 * this.W) * g2;
        y = x * (1 - this.mix) + shifted * this.mix;
      }
      for (let c = 0; c < out.length; c++) out[c][k] = y;
      this.w = (this.w + 1) % this.N;
    }
    return true;
  }
}
registerProcessor('shifter', Shifter);
