// KIIN Studio suite page. One AudioContext, one engine and one transport; Rhythm, Harmony and Mix run in
// same-origin frames and reach this page through window.parent.__kiinHost.
import { createEngine } from '../shared/engine-web/client.js?v=980d7b2';

const $ = (selector) => document.querySelector(selector);
const version = new URL(import.meta.url).search;
const dev = location.pathname.includes('/KIIN-studio/');
const FRAMES = {
  rhythm: (dev ? '../KIIN-rhythm/index.html' : '../') + version,
  harmony: (dev ? '../KIIN-harmony/index.html' : '../harmony/') + version,
};
const MIX_URL = './mix.html' + version;

// Engine inputs: Rhythm uses 0-31, Harmony 32-63. Harmony's own master chain (gain 0.23) becomes its group trim.
const BASE = { rhythm: 0, harmony: 32 };
const TRIM = { rhythm: 1, harmony: 0.23 };
const APPS = ['rhythm', 'harmony'];
const NAMES = { rhythm: 'Rhythm', harmony: 'Harmony' };

let context = null, engine = null, enginePromise = null, rhythmReady = null, outputConnected = false, rhythmParams = false;
let pendingStart = 0;
const apps = {}, waiting = {}, controls = {}, facades = {};
for (const app of APPS) waiting[app] = new Promise((resolve) => { apps[`${app}Resolve`] = resolve; });

let groups = { rhythm: { fader: 1, mute: false, solo: false }, harmony: { fader: 1, mute: false, solo: false } };
try { groups = { ...groups, ...JSON.parse(localStorage.getItem('kiin-suite-groups') || '{}') }; } catch { /* defaults */ }

function applyGroups(immediate) {
  if (!context) return;
  const anySolo = APPS.some((app) => groups[app].solo);
  for (const app of APPS) {
    const g = groups[app];
    const level = g.mute || (anySolo && !g.solo) ? 0 : g.fader * TRIM[app];
    const param = controls[app].offset;
    if (immediate) param.setValueAtTime(level, context.currentTime);
    else param.setTargetAtTime(level, context.currentTime, 0.015);
  }
}

function getContext() {
  if (!context) {
    context = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    for (const app of APPS) {
      const source = context.createConstantSource();
      source.offset.value = 0;
      source.start();
      controls[app] = source;
    }
    applyGroups(true);
    context.addEventListener('statechange', renderState);
    renderState();
  }
  return context;
}

function makeFacade(app) {
  const base = BASE[app], taps = new Map();
  const sink = app === 'rhythm' ? null : context.createGain();
  return {
    node: app === 'rhythm' ? engine.node : sink,
    maxInputs: app === 'rhythm' ? BASE.harmony : engine.maxInputs - BASE.harmony,
    sampleRate: engine.sampleRate,
    connectSource(source, index, outputIndex = 0) {
      if (index < 0 || index >= this.maxInputs) throw new RangeError(`Input ${index} is out of range`);
      const tap = context.createGain();
      tap.gain.value = 0;
      tap.channelCount = 2; tap.channelCountMode = 'explicit'; tap.channelInterpretation = 'speakers';
      controls[app].connect(tap.gain);
      source.connect(tap, outputIndex);
      tap.connect(engine.node, 0, base + index);
      taps.set(`${index}`, { source, tap, outputIndex });
      taps.get(`${index}`).key = source;
    },
    disconnectSource(source, index, outputIndex = 0) {
      const entry = taps.get(`${index}`);
      if (!entry || entry.source !== source) return;
      try { source.disconnect(entry.tap, outputIndex); } catch { /* already gone */ }
      try { controls[app].disconnect(entry.tap.gain); } catch { /* already gone */ }
      entry.tap.disconnect();
      taps.delete(`${index}`);
    },
    connect(destination) {
      if (app !== 'rhythm') return;
      engine.node.connect(destination);
      outputConnected = true;
    },
    // Effect settings belong to the suite (the Rhythm project's effects); Harmony only seeds them if Rhythm hasn't.
    setParams(values) {
      if (app === 'rhythm' || !rhythmParams) engine.setParams(values);
      if (app === 'rhythm') rhythmParams = true;
    },
    setParam(id, value) { if (app === 'rhythm' || !rhythmParams) engine.setParam(id, value); },
    setInputParam(input, id, value) { engine.setInputParam(base + input, id, value); },
    setMasterGain() {},
    setLoad() {},
    onMeter(fn) { if (app === 'rhythm') engine.onMeter(fn); },
    get meter() { return engine.meter; },
  };
}

async function ensureRhythmReady() {
  rhythmReady ||= (async () => {
    try { await Promise.race([waiting.rhythm, new Promise((_, reject) => setTimeout(reject, 8000))]); await apps.rhythm.prepare(); } catch { /* fall through */ }
    if (!outputConnected) { engine.node.connect(context.destination); outputConnected = true; }
  })();
  return rhythmReady;
}

const host = {
  get context() { return context; },
  getContext,
  async engineFor(app, options = {}) {
    getContext();
    enginePromise ||= createEngine(context, { params: options.params || {} }).then((made) => { engine = made; return made; });
    await enginePromise;
    for (const [input, id, value] of options.inputParams || []) engine.setInputParam(BASE[app] + input, id, value);
    if (options.params && (app === 'rhythm' || !rhythmParams)) { engine.setParams(options.params); if (app === 'rhythm') rhythmParams = true; }
    facades[app] ||= makeFacade(app);
    if (app === 'harmony') await ensureRhythmReady();
    return facades[app];
  },
  // The shared start time chosen by Play, once, for every app that starts within the window.
  takeStart() {
    return context && pendingStart > context.currentTime + 0.01 ? pendingStart : undefined;
  },
  register(api) {
    apps[api.id] = api;
    apps[`${api.id}Resolve`](api);
    if (api.id === 'rhythm') { $('#bpm').value = api.tempo; apps.harmony?.setTempo(api.tempo); }
    else if (apps.rhythm) api.setTempo(apps.rhythm.tempo);
  },
  toggle,
};
window.__kiinHost = host;

const anyPlaying = () => APPS.some((app) => apps[app]?.playing);

async function toggle() {
  if (anyPlaying()) {
    for (const app of APPS) if (apps[app]?.playing) apps[app].toggle();
    renderState();
    return;
  }
  const ctx = getContext();
  await ctx.resume();
  const ready = APPS.map((app) => apps[app]).filter(Boolean);
  await Promise.all(ready.map((api) => api.prepare()));
  const bpm = Math.min(240, Math.max(40, Number($('#bpm').value) || 120));
  for (const api of ready) api.setTempo(bpm);
  pendingStart = ctx.currentTime + 0.35;
  for (const api of ready) api.toggle();
  setTimeout(() => { pendingStart = 0; }, 1500);
  renderState();
}

function renderState() {
  const playing = anyPlaying();
  $('#play').setAttribute('aria-pressed', String(playing));
  $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  $('#bpm').disabled = playing;
  $('#state').textContent = context ? context.state : '';
}

$('#play').addEventListener('click', () => toggle().catch(() => renderState()));
$('#stop').addEventListener('click', () => { for (const app of APPS) if (apps[app]?.playing) apps[app].toggle(); renderState(); });
$('#bpm').addEventListener('change', () => {
  const value = Math.min(240, Math.max(40, Math.round(Number($('#bpm').value) || 120)));
  $('#bpm').value = value;
  for (const app of APPS) apps[app]?.setTempo(value);
});
setInterval(renderState, 250);

// Frames and tabs.
function addFrame(pane, src, title) {
  const frame = document.createElement('iframe');
  frame.title = title; frame.allow = 'autoplay; midi'; frame.src = src;
  pane.prepend(frame);
  return frame;
}
addFrame($('#pane-rhythm'), FRAMES.rhythm, 'Rhythm');
addFrame($('#pane-harmony'), FRAMES.harmony, 'Harmony');
addFrame($('#pane-mix'), MIX_URL, 'Mix');

const tabs = ['rhythm', 'harmony', 'mix'];
function selectTab(name) {
  for (const tab of tabs) {
    $(`#tab-${tab}`).setAttribute('aria-selected', String(tab === name));
    $(`#pane-${tab}`).setAttribute('aria-hidden', String(tab !== name));
  }
  if (name === 'mix') renderGroups();
}
for (const tab of tabs) $(`#tab-${tab}`).addEventListener('click', () => selectTab(tab));

// Group buses: fader, mute and solo per app, with its tracks beneath.
function saveGroups() { try { localStorage.setItem('kiin-suite-groups', JSON.stringify(groups)); } catch { /* private mode */ } }
function renderGroups() {
  const root = $('#groups');
  if (!root.children.length) {
    for (const app of APPS) {
      const section = document.createElement('div');
      section.className = 'group'; section.dataset.app = app;
      section.innerHTML = `<div class="group-head"><strong>${NAMES[app]}</strong>
        <input type="range" min="0" max="125" step="1" aria-label="${NAMES[app]} level"><output></output>
        <button type="button" data-k="mute" aria-pressed="false">M</button><button type="button" data-k="solo" aria-pressed="false">S</button></div>
        <ul class="group-tracks"></ul>`;
      const slider = section.querySelector('input'), out = section.querySelector('output');
      const show = () => {
        slider.value = Math.round(groups[app].fader * 100); out.textContent = `${slider.value}%`;
        for (const b of section.querySelectorAll('button')) b.setAttribute('aria-pressed', String(groups[app][b.dataset.k]));
      };
      slider.addEventListener('input', () => { groups[app].fader = Number(slider.value) / 100; show(); saveGroups(); applyGroups(); });
      for (const b of section.querySelectorAll('button')) b.addEventListener('click', () => {
        groups[app][b.dataset.k] = !groups[app][b.dataset.k]; show(); saveGroups(); applyGroups();
      });
      show();
      root.append(section);
    }
  }
  for (const section of root.children) {
    const list = section.querySelector('.group-tracks'), api = apps[section.dataset.app];
    const names = api ? api.tracks().map((t) => t.name) : [];
    if (names.join('\n') !== list.dataset.names) {
      list.dataset.names = names.join('\n');
      list.replaceChildren(...names.map((name) => Object.assign(document.createElement('li'), { textContent: name })));
    }
  }
}
setInterval(() => { if ($('#pane-mix').getAttribute('aria-hidden') === 'false') renderGroups(); }, 1500);

window.kiinSuite = { host, groups, selectTab };
