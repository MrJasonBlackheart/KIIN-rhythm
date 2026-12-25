import { createEngine, PARAMS, PARAM_INDEX, noteMs } from '../shared/engine-web/client.js?v=e18144a';
import { REVERB_PRESETS, DELAY_PRESETS, presetValues } from '../shared/mixer/presets.js?v=e18144a';
import { createEffects as createRhythmEffects } from '../audio.js?v=e18144a';
import { DEFAULT_EFFECTS as RHYTHM_DEFAULTS } from '../core.js?v=e18144a';
import { createEffects as createHarmonyEffects } from './legacy-harmony-effects.js?v=e18144a';
import { DEFAULT_EFFECTS as HARMONY_DEFAULTS } from '../harmony/core.js?v=e18144a';
import { SOURCES } from './dry-sources.js?v=e18144a';

const $ = (id) => document.getElementById(id);
const byId = Object.fromEntries(PARAMS.map((p) => [p.id, p]));
const MODE_NAMES = ['Hall', 'Room', 'Plate'];

const REVERB_CONTROLS = ['reverb.decay', 'reverb.size', 'reverb.predelay', 'reverb.diffusion', 'reverb.highDecay', 'reverb.lowDecay',
  'reverb.tone', 'reverb.modDepth', 'reverb.earlyLevel', 'reverb.width', 'reverb.inputHighPass', 'reverb.inputLowPass', 'reverb.level'];
const DELAY_CONTROLS = ['delay.timeL', 'delay.timeR', 'delay.feedback', 'delay.highPass', 'delay.lowPass', 'delay.resonance',
  'delay.drive', 'delay.wowDepth', 'delay.wowRate', 'delay.toReverb', 'delay.level'];
const LABELS = {
  'reverb.decay': 'Decay (T60)', 'reverb.size': 'Size', 'reverb.predelay': 'Pre-delay', 'reverb.diffusion': 'Diffusion',
  'reverb.highDecay': 'High decay ×', 'reverb.lowDecay': 'Low decay ×', 'reverb.tone': 'Tone', 'reverb.modDepth': 'Modulation',
  'reverb.earlyLevel': 'Early reflections', 'reverb.width': 'Width', 'reverb.inputHighPass': 'Input high-pass', 'reverb.inputLowPass': 'Input low-pass',
  'reverb.level': 'Wet level', 'delay.timeL': 'Time L', 'delay.timeR': 'Time R', 'delay.feedback': 'Feedback', 'delay.highPass': 'Loop high-pass',
  'delay.lowPass': 'Loop low-pass', 'delay.resonance': 'Loop resonance', 'delay.drive': 'Saturation drive', 'delay.wowDepth': 'Wow / flutter',
  'delay.wowRate': 'Wow rate', 'delay.toReverb': 'Delay → reverb', 'delay.level': 'Wet level',
};

const values = Object.fromEntries(PARAMS.filter((p) => p.scope !== 'input' && p.scope !== 'master').map((p) => [p.id, p.def]));
const state = {
  tab: 'reverb', source: 'snare', amount: 0.5, bpm: 100,
  trims: { engine: 0, rhythmRoom: 0, rhythmPlate: 0, rhythmDelay: 0, harmony: 0 },
};
let context = null, engine = null, out = null, engineIn = null, rhythm = {}, harmony = null, trimNodes = {};
let active = [], sequenceTimer = null;
const bufferCache = new Map();

const SYSTEMS = {
  reverb: [['engine', 'KIIN engine'], ['rhythmRoom', 'Rhythm room'], ['rhythmPlate', 'Rhythm plate'], ['harmony', 'Harmony reverb']],
  delay: [['engine', 'KIIN engine'], ['rhythmDelay', 'Rhythm delay'], ['harmony', 'Harmony delay']],
};

function fmt(id, v) {
  const u = byId[id].unit;
  if (u === 'ms') return `${v < 100 ? v.toFixed(1) : Math.round(v)} ms`;
  if (u === 's') return `${v.toFixed(2)} s`;
  if (u === 'Hz') return `${Math.round(v)} Hz`;
  return v.toFixed(2) + (u === 'x' ? '×' : '');
}
const toPos = (p, v) => (p.curve === 'log' ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min));
const fromPos = (p, x) => (p.curve === 'log' ? p.min * (p.max / p.min) ** x : p.min + x * (p.max - p.min));

// Keep the existing effects comparable: they follow the shared decay, time and feedback controls where they have them.
function syncRivals() {
  if (!context) return;
  const decay = Math.min(8, Math.max(0.3, values['reverb.decay']));
  const timeS = values['delay.timeL'] / 1000, fb = values['delay.feedback'];
  const reverbOn = state.tab === 'reverb', amount = state.amount;
  for (const type of ['room', 'plate', 'delay']) {
    rhythm[type].fx.update({ ...RHYTHM_DEFAULTS, reverbType: type === 'plate' ? 'plate' : 'room', reverbDecay: decay, delayTime: Math.min(1, Math.max(0.06, timeS)), delayFeedback: Math.min(0.9, fb) });
  }
  harmony.update({
    ...HARMONY_DEFAULTS,
    reverbAmount: reverbOn ? amount : 0, delayAmount: reverbOn ? 0 : amount,
    delayTime: Math.min(1, Math.max(0.06, timeS)), delayFeedback: Math.min(0.7, fb),
  });
}

function pushEngine(list) {
  if (engine) engine.setParams(Object.fromEntries(list.map((id) => [id, values[id]])));
}

function applySends() {
  if (!engine) return;
  const reverbOn = state.tab === 'reverb';
  engine.setInputParam(0, 'input.reverbSend', reverbOn ? state.amount : 0);
  engine.setInputParam(0, 'input.delaySend', reverbOn ? 0 : state.amount);
}

const sliderEls = {};
function setValue(id, v, push = true) {
  const p = byId[id];
  values[id] = Math.min(p.max, Math.max(p.min, v));
  const el = sliderEls[id];
  if (el) { el.input.value = Math.round(toPos(p, values[id]) * 1000); el.out.textContent = fmt(id, values[id]); }
  if (id === 'reverb.mode') $('mode').value = String(values[id]);
  if (id === 'reverb.freeze') $('freeze').checked = values[id] >= 0.5;
  if (id === 'delay.pingPong') $('pingpong').checked = values[id] >= 0.5;
  if (id === 'delay.timeMode') $('timemode').value = String(values[id]);
  if (push) pushEngine([id]);
  if (['reverb.decay', 'delay.timeL', 'delay.feedback'].includes(id)) syncRivals();
}

function buildSliders(host, ids) {
  for (const id of ids) {
    const p = byId[id], row = document.createElement('label');
    row.innerHTML = `<span>${LABELS[id]}</span><output></output><input type="range" min="0" max="1000" step="1">`;
    const input = row.querySelector('input'), outEl = row.querySelector('output');
    sliderEls[id] = { input, out: outEl };
    input.addEventListener('input', () => setValue(id, fromPos(p, input.value / 1000)));
    host.append(row);
    setValue(id, p.def, false);
  }
}

function applyPreset(list, index, defaultsScope) {
  const preset = list[index];
  if (!preset) return;
  const defaults = Object.fromEntries(PARAMS.filter((p) => p.scope === defaultsScope && p.id !== 'reverb.freeze').map((p) => [p.id, p.def]));
  const all = presetValues(preset, defaults);
  // 'delay.level'/'reverb.level' come from the preset or their defaults, so presets are level-comparable.
  for (const [id, v] of Object.entries(all)) setValue(id, v, false);
  pushEngine(Object.keys(all));
  note(`Preset: ${preset.name}`);
}

function note(msg) { $('status').textContent = msg; }

function sourceBuffer() {
  const key = `${state.source}@${context.sampleRate}@${state.bpm}`;
  if (!bufferCache.has(key)) {
    const data = SOURCES[state.source].make(context.sampleRate, state.bpm);
    const buf = context.createBuffer(2, data.length, context.sampleRate);
    buf.getChannelData(0).set(data); buf.getChannelData(1).set(data);
    bufferCache.set(key, buf);
  }
  return bufferCache.get(key);
}

function stopAll() {
  clearTimeout(sequenceTimer); sequenceTimer = null;
  for (const a of active) { try { a.src.stop(); } catch { /* already ended */ } }
  document.querySelectorAll('.sys').forEach((b) => b.classList.remove('on'));
}

function playOn(system) {
  const buf = sourceBuffer(), src = context.createBufferSource(), g = context.createGain();
  src.buffer = buf; src.connect(g);
  const reverbOn = state.tab === 'reverb', sends = [];
  if (system === 'engine') {
    engine.connectSource(g, 0);
    applySends();
  } else if (system === 'harmony') {
    g.connect(harmony.input);
  } else {
    const type = { rhythmPlate: 'plate', rhythmDelay: 'delay' }[system] || 'room', fx = rhythm[type].fx;
    g.connect(trimNodes[system]);
    sends.push(...fx.connect(g, { id: 'audition' }, { reverb: reverbOn ? state.amount * 100 : 0, delay: reverbOn ? 0 : state.amount * 100, time: context.currentTime }));
  }
  const entry = { src, g, sends, system };
  active.push(entry);
  src.start();
  const dispose = () => {
    if (system === 'engine') { try { engine.disconnectSource(g, 0); } catch { /* gone */ } }
    g.disconnect(); sends.forEach((s) => s.disconnect());
    active = active.filter((e) => e !== entry);
  };
  // Leave the effect tail time to ring before the dry/send nodes are removed.
  src.onended = () => setTimeout(dispose, 12000);
  return buf.duration;
}

function highlight(system, on) {
  document.querySelectorAll('.sys').forEach((b) => b.classList.toggle('on', on && b.dataset.sys === system));
}

function play(system) {
  if (!context) return;
  stopAll();
  highlight(system, true);
  playOn(system);
}

function sequence() {
  if (!context) return;
  stopAll();
  const list = SYSTEMS[state.tab].map(([id]) => id);
  const step = (i) => {
    if (i >= list.length) { highlight('', false); return; }
    highlight(list[i], true);
    const dur = playOn(list[i]);
    sequenceTimer = setTimeout(() => step(i + 1), (dur + 3.5) * 1000);
  };
  step(0);
}

function renderSystems() {
  const host = $('systems');
  host.textContent = '';
  for (const [id, label] of SYSTEMS[state.tab]) {
    const wrap = document.createElement('div'); wrap.className = 'sysrow';
    const b = document.createElement('button');
    b.className = 'sys'; b.dataset.sys = id; b.textContent = `▶ ${label}`;
    b.addEventListener('click', () => play(id));
    const trim = document.createElement('label'); trim.className = 'trim';
    trim.innerHTML = `<span>Trim</span><output>${state.trims[id] > 0 ? '+' : ''}${state.trims[id]} dB</output><input type="range" min="-18" max="12" step="0.5" value="${state.trims[id]}">`;
    trim.querySelector('input').addEventListener('input', (e) => {
      state.trims[id] = Number(e.target.value);
      trim.querySelector('output').textContent = `${state.trims[id] > 0 ? '+' : ''}${state.trims[id]} dB`;
      applyTrims();
    });
    wrap.append(b, trim);
    host.append(wrap);
  }
}

function applyTrims() {
  if (!context) return;
  for (const [id, node] of Object.entries(trimNodes)) node.gain.setTargetAtTime(10 ** (state.trims[id] / 20), context.currentTime, 0.02);
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
  $('reverb-panel').hidden = tab !== 'reverb';
  $('delay-panel').hidden = tab !== 'delay';
  renderSystems();
  applySends();
  syncRivals();
}

function applySync() {
  const kind = $('syncKind').value, division = Number($('syncDiv').value);
  const ms = Math.min(4000, noteMs(state.bpm, division, kind));
  setValue('delay.timeL', ms); setValue('delay.timeR', ms);
  note(`Delay synced: ${ms.toFixed(1)} ms at ${state.bpm} BPM`);
}

async function start() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) { note('Web Audio is unavailable in this browser.'); return; }
  $('start').disabled = true;
  try {
    context = new Ctx({ latencyHint: 'interactive' });
    await context.resume();
    engine = await createEngine(context, { inputs: 1 });
    out = context.createGain(); out.gain.value = 0.8; out.connect(context.destination);
    for (const id of Object.keys(state.trims)) {
      trimNodes[id] = context.createGain(); trimNodes[id].connect(out);
    }
    engine.connect(trimNodes.engine);
    // Existing effects run unmodified: Rhythm's per-track room/plate/delay and Harmony's reverb/delay.
    const rhythmDest = { room: trimNodes.rhythmRoom, plate: trimNodes.rhythmPlate, delay: trimNodes.rhythmDelay };
    for (const type of ['room', 'plate', 'delay']) {
      rhythm[type] = { fx: createRhythmEffects(context, rhythmDest[type], { ...RHYTHM_DEFAULTS, reverbType: type === 'plate' ? 'plate' : 'room' }) };
    }
    harmony = createHarmonyEffects(context, trimNodes.harmony, { ...HARMONY_DEFAULTS });
    pushEngine(Object.keys(values));
    applySends(); applyTrims(); syncRivals();
    document.body.classList.add('ready');
    $('start').textContent = 'Audio ready';
    note(`Ready. ${context.sampleRate} Hz, base latency ${(context.baseLatency * 1000).toFixed(1)} ms. Tap a ▶ button to listen.`);
    context.onstatechange = () => { $('resume').hidden = context.state === 'running'; };
  } catch (e) {
    $('start').disabled = false;
    note(`Could not start: ${e.message}`);
  }
}

function init() {
  buildSliders($('reverb-sliders'), REVERB_CONTROLS);
  buildSliders($('delay-sliders'), DELAY_CONTROLS);
  for (const [i, n] of MODE_NAMES.entries()) $('mode').add(new Option(n, String(i)));
  $('mode').addEventListener('change', () => setValue('reverb.mode', Number($('mode').value)));
  $('freeze').addEventListener('change', () => setValue('reverb.freeze', $('freeze').checked ? 1 : 0));
  $('pingpong').addEventListener('change', () => setValue('delay.pingPong', $('pingpong').checked ? 1 : 0));
  $('timemode').addEventListener('change', () => setValue('delay.timeMode', Number($('timemode').value)));
  REVERB_PRESETS.forEach((p, i) => $('reverb-preset').add(new Option(`${MODE_NAMES[p.mode]} · ${p.name}`, String(i))));
  DELAY_PRESETS.forEach((p, i) => $('delay-preset').add(new Option(p.name, String(i))));
  $('reverb-preset').addEventListener('change', () => applyPreset(REVERB_PRESETS, Number($('reverb-preset').value), 'reverb'));
  $('delay-preset').addEventListener('change', () => applyPreset(DELAY_PRESETS, Number($('delay-preset').value), 'delay'));
  for (const [id, s] of Object.entries(SOURCES)) $('source').add(new Option(s.label, id));
  $('source').addEventListener('change', () => { state.source = $('source').value; });
  $('amount').addEventListener('input', () => {
    state.amount = $('amount').value / 100;
    $('amount-out').textContent = `${$('amount').value}%`;
    applySends(); syncRivals();
  });
  $('bpm').addEventListener('change', () => { state.bpm = Math.min(240, Math.max(40, Number($('bpm').value) || 100)); $('bpm').value = state.bpm; });
  $('sync').addEventListener('click', applySync);
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('start').addEventListener('click', start);
  $('resume').addEventListener('click', () => context?.resume());
  $('stop').addEventListener('click', stopAll);
  $('sequence').addEventListener('click', sequence);
  setValue('reverb.mode', 0, false);
  setTab('reverb');
  $('reverb-preset').value = '0'; applyPreset(REVERB_PRESETS, 0, 'reverb');
  $('delay-preset').value = '1'; applyPreset(DELAY_PRESETS, 1, 'delay');
  note('Press Start audio, then a ▶ button. Nothing plays by itself.');
  window.__audition = { state, values, setValue, play, sequence, stopAll, get engine() { return engine; }, PARAM_INDEX };
}

init();
