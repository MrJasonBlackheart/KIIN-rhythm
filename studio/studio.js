import { createEngine, MAX_INPUTS } from '../shared/engine-web/client.js?v=1ac680e';

const $ = (id) => document.getElementById(id);
const log = [];
let context = null;
let engine = null;
let tones = [];
let playing = false;

function setPlaying(on) {
  playing = on;
  $('start').textContent = on ? 'Audio running' : 'Start audio';
  $('start').disabled = on;
  $('stop').disabled = !on;
}

function note(msg) {
  log.push(`${new Date().toISOString().slice(11, 19)} ${msg}`);
  if (log.length > 12) log.shift();
  render();
}

function render(meter) {
  const lines = [];
  if (context) {
    lines.push(`context: ${context.state}   sampleRate: ${context.sampleRate} Hz`);
    lines.push(`baseLatency: ${(context.baseLatency * 1000).toFixed(1)} ms   outputLatency: ${context.outputLatency === undefined ? 'n/a' : (context.outputLatency * 1000).toFixed(1) + ' ms'}`);
  }
  if (engine) lines.push(`engine: ready, ${engine.maxInputs} inputs, active tones: ${tones.length}`);
  if (meter) lines.push(`blocks: ${meter.blocks}   sanitized samples: ${meter.sanitized}`);
  lines.push('', ...log);
  $('status').textContent = lines.join('\n') || 'Not started.';
}

// Frequencies spread over ~5 octaves so each track is audible as a separate tone.
const toneFreq = (i) => 110 * Math.pow(2, (i * 7 % 60) / 12);

function setTones(n) {
  if (!context || !engine) return;
  while (tones.length > n) {
    const t = tones.pop();
    engine.disconnectSource(t.gain, tones.length);
    t.osc.stop();
    t.osc.disconnect();
  }
  while (tones.length < n) {
    const i = tones.length;
    const osc = new OscillatorNode(context, { frequency: toneFreq(i), type: 'sine' });
    const gain = new GainNode(context, { gain: Math.min(0.12, 0.4 / n) });
    osc.connect(gain);
    engine.connectSource(gain, i);
    osc.start();
    tones.push({ osc, gain });
  }
  const g = Math.min(0.12, 0.4 / Math.max(1, n));
  for (const t of tones) t.gain.gain.setTargetAtTime(g, context.currentTime, 0.02);
  if (n > 0) $('tracks-out').textContent = n >= MAX_INPUTS ? `${n} (engine limit)` : String(n);
  render();
}

async function start() {
  if (context) {
    if (context.state !== 'running') await context.resume();
    setTones(Number($('tracks').value));
    setPlaying(true);
    note('started');
    return;
  }
  // Created inside the tap handler so iOS lets it run.
  context = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  context.onstatechange = () => { note(`context state: ${context.state}`); syncResume(); };
  try {
    engine = await createEngine(context);
  } catch (err) {
    note(`engine failed: ${err.message}`);
    return;
  }
  engine.connect(context.destination);
  engine.onMeter((m) => {
    const pct = (v) => `${Math.min(100, Math.round(Math.sqrt(v) * 100))}%`;
    $('mL').style.width = pct(m.peakL);
    $('mR').style.width = pct(m.peakR);
    render(m);
  });
  engine.setMasterGain(Number($('master').value));
  engine.setLoad(Number($('load').value));
  await context.resume();
  setTones(Number($('tracks').value));
  setPlaying(true);
  note('started');
}

function syncResume() {
  $('resume').hidden = !context || context.state === 'running';
}

async function resume() {
  if (context && context.state !== 'running') {
    try { await context.resume(); } catch (err) { note(`resume failed: ${err.message}`); }
  }
  syncResume();
}

$('start').addEventListener('click', start);
$('resume').addEventListener('click', resume);
$('stop').addEventListener('click', () => {
  setTones(0);
  setPlaying(false);
  note('tones stopped');
});
$('tracks').addEventListener('input', (e) => {
  const n = Number(e.target.value);
  $('tracks-out').textContent = String(n);
  if (playing) setTones(n);
});
$('master').addEventListener('input', (e) => {
  $('master-out').textContent = Number(e.target.value).toFixed(2);
  if (engine) engine.setMasterGain(Number(e.target.value));
});
$('load').addEventListener('input', (e) => {
  $('load-out').textContent = e.target.value;
  if (engine) engine.setLoad(Number(e.target.value));
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
document.addEventListener('touchend', () => { if (context && context.state !== 'running') resume(); }, { passive: true });

// Offline self-test: the engine path must equal a plain Web Audio sum.
async function renderOffline(useEngine) {
  const rate = 48000;
  const ctx = new OfflineAudioContext(2, rate, rate);
  const inputsUsed = [0, 1, 7, 63];
  const sources = inputsUsed.map((idx, k) => {
    const osc = new OscillatorNode(ctx, { frequency: 220 * (k + 1), type: 'sawtooth' });
    const g = new GainNode(ctx, { gain: 0.1 });
    osc.connect(g);
    osc.start();
    return { g, idx };
  });
  if (useEngine) {
    const eng = await createEngine(ctx);
    for (const s of sources) eng.connectSource(s.g, s.idx);
    eng.connect(ctx.destination);
  } else {
    for (const s of sources) s.g.connect(ctx.destination);
  }
  return ctx.startRendering();
}

async function selfTest() {
  const out = $('selftest-out');
  out.textContent = 'Rendering…';
  try {
    const [a, b] = [await renderOffline(true), await renderOffline(false)];
    let maxDiff = 0, peak = 0;
    for (let c = 0; c < 2; c++) {
      const x = a.getChannelData(c), y = b.getChannelData(c);
      for (let i = 0; i < x.length; i++) {
        maxDiff = Math.max(maxDiff, Math.abs(x[i] - y[i]));
        peak = Math.max(peak, Math.abs(y[i]));
      }
    }
    const pass = maxDiff < 1e-6 && peak > 0.05;
    out.textContent = `${pass ? 'PASS' : 'FAIL'}: max difference ${maxDiff.toExponential(2)} (reference peak ${peak.toFixed(3)})`;
    window.__selfTest = { pass, maxDiff, peak };
  } catch (err) {
    out.textContent = `FAIL: ${err.message}`;
    window.__selfTest = { pass: false, error: err.message };
  }
}
$('selftest').addEventListener('click', selfTest);
