// Voice Box: mic -> voice effects -> VB-Cable (or any output).
const BASE = { pitch: 0, vibDepth: 0, vibRate: 5, ring: 0, ringFreq: 40, drive: 0, hp: 30, lp: 18000, bass: 0,
  comb: 0, combMs: 6, combFb: 0.5, echo: 0, echoTime: 0.3, echoFb: 0.35, reverb: 0, gain: 1 };

const VOICES = [
  { id: 'normal', name: 'Normal', emoji: '🎙️', key: '0', p: {} },
  { id: 'chipmunk', name: 'Chipmunk', emoji: '🐿️', key: '1', p: { pitch: 8, hp: 150 } },
  { id: 'giant', name: 'Giant', emoji: '🗿', key: '2', p: { pitch: -8, bass: 6, reverb: 0.15 } },
  { id: 'villain', name: 'Villain', emoji: '😈', key: '3', p: { pitch: -4, drive: 0.25, bass: 4, reverb: 0.25 } },
  { id: 'monster', name: 'Monster', emoji: '👹', key: '4', p: { pitch: -12, drive: 0.5, bass: 6, reverb: 0.1, gain: 1.2 } },
  { id: 'robot', name: 'Robot', emoji: '🤖', key: '5', p: { ring: 1, ringFreq: 45, comb: 0.45, combMs: 8, combFb: 0.6, gain: 1.3 } },
  { id: 'alien', name: 'Alien', emoji: '👽', key: '6', p: { pitch: 5, vibDepth: 1, vibRate: 6, ring: 0.3, ringFreq: 600, comb: 0.3, combMs: 3, combFb: 0.6 } },
  { id: 'radio', name: 'Radio', emoji: '📻', key: '7', p: { hp: 450, lp: 3000, drive: 0.4, gain: 1.3 } },
  { id: 'cave', name: 'Cave Echo', emoji: '🕳️', key: '8', p: { echo: 0.4, echoTime: 0.35, echoFb: 0.4, reverb: 0.5 } },
  { id: 'stadium', name: 'Stadium', emoji: '🏟️', key: '9', p: { pitch: -2, reverb: 0.45, echo: 0.2, echoTime: 0.12, echoFb: 0.25 } },
  { id: 'oldman', name: 'Old Man', emoji: '👴', key: '-', p: { pitch: -2, vibDepth: 0.45, vibRate: 7, hp: 220, lp: 4500, drive: 0.12, gain: 1.2 } },
];

const $ = (id) => document.getElementById(id);
const store = (() => { try { return JSON.parse(localStorage.getItem('voicebox') || '{}'); } catch { return {}; } })();
const save = () => { try { localStorage.setItem('voicebox', JSON.stringify(store)); } catch {} };
store.tweaks = store.tweaks || {};

let ctx, stream, src, N = {}, current = store.voice || 'normal', muted = false;
const outAudio = new Audio(), monAudio = new Audio();
outAudio.autoplay = monAudio.autoplay = true;

function paramsFor(id) {
  const v = VOICES.find((x) => x.id === id) || VOICES[0];
  return { ...BASE, ...v.p, ...(store.tweaks[id] || {}) };
}

function curve(drive) {
  const k = drive * 50, n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
  return c;
}

function impulse(sec) {
  const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return b;
}

async function build() {
  ctx = new AudioContext({ latencyHint: 'interactive' });
  await ctx.audioWorklet.addModule('/shifter.js');
  const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  N.in = g();
  N.shift = new AudioWorkletNode(ctx, 'shifter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  N.ringDry = g(1); N.ringWet = g(0); N.ringMod = g(0); N.ringSum = g(1);
  N.osc = ctx.createOscillator(); N.osc.frequency.value = 40; N.osc.connect(N.ringMod.gain); N.osc.start();
  N.shaper = ctx.createWaveShaper(); N.shaper.oversample = '4x'; N.shaper.curve = curve(0);
  N.hp = ctx.createBiquadFilter(); N.hp.type = 'highpass'; N.hp.frequency.value = 30;
  N.lp = ctx.createBiquadFilter(); N.lp.type = 'lowpass'; N.lp.frequency.value = 18000;
  N.bass = ctx.createBiquadFilter(); N.bass.type = 'lowshelf'; N.bass.frequency.value = 220;
  N.mix = g(1);
  N.combD = ctx.createDelay(0.05); N.combFb = g(0); N.combWet = g(0);
  N.echoD = ctx.createDelay(2); N.echoFb = g(0); N.echoWet = g(0);
  N.rev = ctx.createConvolver(); N.rev.buffer = impulse(2.5); N.revWet = g(0);
  N.sum = g(1);
  N.comp = ctx.createDynamicsCompressor(); N.comp.threshold.value = -14; N.comp.ratio.value = 4;
  N.master = g(1);
  N.inMeter = ctx.createAnalyser(); N.outMeter = ctx.createAnalyser();
  N.dest = ctx.createMediaStreamDestination();

  N.in.connect(N.inMeter);
  N.in.connect(N.shift);
  N.shift.connect(N.ringDry).connect(N.ringSum);
  N.shift.connect(N.ringMod).connect(N.ringWet).connect(N.ringSum);
  N.ringSum.connect(N.shaper).connect(N.hp).connect(N.lp).connect(N.bass).connect(N.mix);
  N.bass.connect(N.combD); N.combD.connect(N.combFb).connect(N.combD); N.combD.connect(N.combWet).connect(N.mix);
  N.mix.connect(N.sum);
  N.mix.connect(N.echoD); N.echoD.connect(N.echoFb).connect(N.echoD); N.echoD.connect(N.echoWet).connect(N.sum);
  N.mix.connect(N.rev).connect(N.revWet).connect(N.sum);
  N.sum.connect(N.comp).connect(N.master);
  N.master.connect(N.outMeter);
  N.master.connect(N.dest);
  outAudio.srcObject = N.dest.stream;
  monAudio.srcObject = N.dest.stream;
}

function apply(id) {
  if (!ctx) return;
  const p = paramsFor(id), t = ctx.currentTime, set = (a, v) => a.setTargetAtTime(v, t, 0.03);
  set(N.shift.parameters.get('semitones'), p.pitch);
  set(N.shift.parameters.get('vibDepth'), p.vibDepth);
  set(N.shift.parameters.get('vibRate'), p.vibRate);
  set(N.ringWet.gain, p.ring); set(N.ringDry.gain, 1 - p.ring); set(N.osc.frequency, p.ringFreq);
  N.shaper.curve = curve(p.drive);
  set(N.hp.frequency, p.hp); set(N.lp.frequency, p.lp); set(N.bass.gain, p.bass);
  set(N.combD.delayTime, p.combMs / 1000); set(N.combFb.gain, p.comb ? p.combFb : 0); set(N.combWet.gain, p.comb);
  set(N.echoD.delayTime, p.echoTime); set(N.echoFb.gain, p.echo ? p.echoFb : 0); set(N.echoWet.gain, p.echo);
  set(N.revWet.gain, p.reverb);
  set(N.master.gain, muted ? 0 : p.gain / (1 + p.drive * 0.8));
}

// ---------- UI ----------
function renderVoices() {
  $('voices').innerHTML = VOICES.map((v) =>
    `<button class="voice${v.id === current ? ' on' : ''}" data-id="${v.id}"><span class="em">${v.emoji}</span><span class="nm">${v.name}</span><span class="key">${v.key}</span></button>`).join('');
  $('voices').querySelectorAll('.voice').forEach((b) => b.onclick = () => pick(b.dataset.id));
}

function renderTweaks() {
  const p = paramsFor(current);
  $('tPitch').value = p.pitch; $('vPitch').textContent = (p.pitch > 0 ? '+' : '') + p.pitch;
  $('tEcho').value = p.echo; $('tReverb').value = p.reverb; $('tRobot').value = p.ring;
  $('tweakName').textContent = (VOICES.find((v) => v.id === current) || VOICES[0]).name;
}

function pick(id) {
  current = id; store.voice = id; save();
  renderVoices(); renderTweaks(); apply(id);
}

function tweak(key, val) {
  const t = store.tweaks[current] = store.tweaks[current] || {};
  t[key] = Number(val);
  save(); renderTweaks(); apply(current);
}

function setMute(m) {
  muted = m;
  $('mute').classList.toggle('on', m);
  $('mute').textContent = m ? '🔇 Muted (M)' : '🔊 Live (M)';
  apply(current);
}

async function fillDevices() {
  const list = await navigator.mediaDevices.enumerateDevices();
  const mics = list.filter((d) => d.kind === 'audioinput' && !/cable/i.test(d.label));
  const outs = list.filter((d) => d.kind === 'audiooutput');
  const opt = (d) => `<option value="${d.deviceId}">${d.label || 'Device'}</option>`;
  $('mic').innerHTML = mics.map(opt).join('');
  $('send').innerHTML = outs.map(opt).join('');
  $('hearDev').innerHTML = outs.filter((d) => !/cable/i.test(d.label)).map(opt).join('');
  if (store.mic && mics.some((d) => d.deviceId === store.mic)) $('mic').value = store.mic;
  const cable = outs.find((d) => /cable input/i.test(d.label));
  if (store.send && outs.some((d) => d.deviceId === store.send)) $('send').value = store.send;
  else if (cable) $('send').value = cable.deviceId;
  if (store.hearDev && outs.some((d) => d.deviceId === store.hearDev)) $('hearDev').value = store.hearDev;
  $('cableWarn').hidden = !!cable;
}

async function openMic() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (src) src.disconnect();
  const id = $('mic').value || store.mic;
  stream = await navigator.mediaDevices.getUserMedia({ audio: {
    deviceId: id ? { exact: id } : undefined, echoCancellation: false, autoGainControl: false,
    noiseSuppression: store.clean !== false, channelCount: 1 } });
  src = ctx.createMediaStreamSource(stream);
  src.connect(N.in);
}

async function routeOut() {
  try { if (outAudio.setSinkId) await outAudio.setSinkId($('send').value || ''); } catch (e) { status('Could not use that output: ' + e.message); }
  try { if (monAudio.setSinkId) await monAudio.setSinkId($('hearDev').value || ''); } catch {}
  monAudio.muted = !store.hear;
  monAudio.volume = store.hearVol ?? 0.6;
  outAudio.play().catch(() => {}); monAudio.play().catch(() => {});
}

function status(t) { $('status').textContent = t; }

function meters() {
  const a = new Float32Array(1024);
  const lvl = (an) => { an.getFloatTimeDomainData(a); let s = 0; for (const x of a) s += x * x; return Math.min(1, Math.sqrt(s / a.length) * 4); };
  const tick = () => {
    $('inBar').style.width = (lvl(N.inMeter) * 100) + '%';
    $('outBar').style.width = (lvl(N.outMeter) * 100) + '%';
    requestAnimationFrame(tick);
  };
  tick();
}

async function start() {
  $('start').disabled = true; status('Starting...');
  try {
    await build();
    await navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => s.getTracks().forEach((t) => t.stop()));
    await fillDevices();
    await openMic();
    await routeOut();
    apply(current); meters();
    document.body.classList.add('running');
    status('Running. Keep this tab open while you stream.');
  } catch (e) {
    $('start').disabled = false;
    status('Could not start: ' + e.message);
  }
}

$('start').onclick = start;
$('mute').onclick = () => setMute(!muted);
$('mic').onchange = async () => { store.mic = $('mic').value; save(); await openMic(); };
$('send').onchange = async () => { store.send = $('send').value; save(); await routeOut(); };
$('hearDev').onchange = async () => { store.hearDev = $('hearDev').value; save(); await routeOut(); };
$('hear').checked = !!store.hear;
$('hear').onchange = () => { store.hear = $('hear').checked; save(); routeOut(); };
$('hearVol').value = store.hearVol ?? 0.6;
$('hearVol').oninput = () => { store.hearVol = Number($('hearVol').value); save(); monAudio.volume = store.hearVol; };
$('clean').checked = store.clean !== false;
$('clean').onchange = async () => { store.clean = $('clean').checked; save(); if (ctx) await openMic(); };
$('tPitch').oninput = (e) => tweak('pitch', e.target.value);
$('tEcho').oninput = (e) => tweak('echo', e.target.value);
$('tReverb').oninput = (e) => tweak('reverb', e.target.value);
$('tRobot').oninput = (e) => tweak('ring', e.target.value);
$('reset').onclick = () => { delete store.tweaks[current]; save(); renderTweaks(); apply(current); };

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const v = VOICES.find((x) => x.key === e.key);
  if (v) { pick(v.id); return; }
  if (e.key === 'm' || e.key === 'M') setMute(!muted);
});

renderVoices(); renderTweaks();
