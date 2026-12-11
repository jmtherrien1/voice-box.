// npm test: runs the pitch shifter in Node and checks it really changes pitch.
const fs = require('fs');
const path = require('path');
let Proc;
globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class {};
globalThis.registerProcessor = (name, c) => { Proc = c; };
eval(fs.readFileSync(path.join(__dirname, '../public/shifter.js'), 'utf8'));

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

function run(semi, freq = 220, secs = 1.5) {
  const p = new Proc();
  const n = 128, out = [];
  let t = 0;
  for (let b = 0; b < (secs * 48000) / n; b++) {
    const inp = new Float32Array(n), o = new Float32Array(n);
    for (let k = 0; k < n; k++, t++) inp[k] = Math.sin(2 * Math.PI * freq * t / 48000);
    p.process([[inp]], [[o]], { semitones: [semi], vibDepth: [0], vibRate: [5] });
    out.push(...o);
  }
  return out;
}
function freqOf(x) {
  // autocorrelation pitch on the last 0.5 s
  const s = x.slice(-24000), lo = 48000 / 1000, hi = 48000 / 50;
  let best = 0, bestLag = 0;
  for (let lag = Math.floor(lo); lag < hi; lag++) {
    let c = 0;
    for (let i = 0; i + lag < s.length; i += 2) c += s[i] * s[i + lag];
    if (c > best) { best = c; bestLag = lag; }
  }
  return 48000 / bestLag;
}

const same = run(0);
ok(Math.abs(freqOf(same) - 220) < 5, 'Normal keeps the pitch (' + freqOf(same).toFixed(1) + ' Hz)');
const up = freqOf(run(12));
ok(Math.abs(up - 440) < 15, 'Up 12 doubles the pitch (' + up.toFixed(1) + ' Hz)');
const down = freqOf(run(-12, 440));
ok(Math.abs(down - 220) < 10, 'Down 12 halves the pitch (' + down.toFixed(1) + ' Hz)');
const loud = run(-8).slice(-24000).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
ok(loud > 0.5 && loud < 1.5, 'Shifted voice keeps its volume (' + loud.toFixed(2) + ')');
ok(run(5).every(Number.isFinite), 'No broken samples');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const ids = [...app.matchAll(/\$\('([a-zA-Z]+)'\)/g)].map((m) => m[1]);
const missing = [...new Set(ids)].filter((id) => !html.includes(`id="${id}"`));
ok(missing.length === 0, 'Every page part the code uses exists' + (missing.length ? ': ' + missing : ''));
ok(!/openai|api_key/i.test(app), 'No OpenAI or keys anywhere');

console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed');
process.exit(fails ? 1 : 0);
