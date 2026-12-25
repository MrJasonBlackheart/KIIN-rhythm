// KIIN / Mix effects panel: one UI for Rhythm, Harmony and the standalone Mix page.
// Controls carry stable keys (data-mix-key). Rhythm keeps its original element ids and Harmony its
// data-effect attributes, so each app wires the controls exactly as it always did.
import { REVERB_TYPES, presetsFor, presetSettings } from '../mixer/reverb-map.js?v=c6a31e9';

const version = new URL(import.meta.url).search;
const assetUrl = (name) => new URL(name, import.meta.url).href.split('?')[0] + version;

const pct = (v) => `${Math.round(v * 100)}%`;
const secs = (v) => `${v} s`;
const ms = (v) => `${Math.round(v * 1000)} ms`;
const amount = (v) => (v ? pct(v) : 'Off');
const khz = (v) => `${(v / 1000).toFixed(1)} kHz`;

const TYPE_OPTIONS = [['hall', 'Hall'], ['room', 'Room'], ['plate', 'Plate']];

// Control kinds: range {min,max,step,def,fmt}, select {options}, check.
const REVERB_COMMON = [
  { key: 'reverbType', kind: 'select', label: 'Reverb type', options: TYPE_OPTIONS, def: 'room' },
  { key: 'reverbPreset', kind: 'select', label: 'Reverb preset', def: '' },
  { key: 'reverbDecay', kind: 'range', label: 'Reverb decay', min: 0.1, max: 5, step: 0.1, def: 1.5, fmt: secs },
];

export const SCHEMAS = {
  rhythm: [
    { title: 'Reverb', controls: REVERB_COMMON },
    { title: 'Delay', controls: [
      { key: 'delayTime', kind: 'range', label: 'Delay time', min: 0.05, max: 1, step: 0.01, def: 0.25, fmt: secs },
      { key: 'delayFeedback', kind: 'range', label: 'Delay feedback', min: 0, max: 0.8, step: 0.01, def: 0.35, fmt: pct },
      { key: 'delayDark', kind: 'range', label: 'Delay darkness', min: 0, max: 1, step: 0.01, def: 0, fmt: pct, title: 'Dub delay: each repeat gets darker.' },
    ] },
    { title: 'Master', controls: [
      { key: 'tapeSat', kind: 'range', label: 'Tape saturation', min: 0, max: 1, step: 0.01, def: 0, fmt: pct },
      { key: 'tapeWow', kind: 'range', label: 'Tape wow', min: 0, max: 1, step: 0.01, def: 0, fmt: pct, title: 'Slow pitch drift and flutter on the master.' },
      { key: 'crush', kind: 'range', label: 'Bit crush', min: 0, max: 1, step: 0.01, def: 0, fmt: pct, title: 'Reduces the master bit depth from 16 down to 5 bits.' },
      { key: 'limiter', kind: 'check', label: 'Master limiter', def: false },
    ] },
    { title: 'Texture', controls: [
      { key: 'noise', kind: 'range', label: 'Noise', min: 0, max: 1, step: 0.01, def: 0, fmt: pct, title: 'Constant hiss and crackle bed while playing.' },
      { key: 'vinyl', kind: 'range', label: 'Vinyl', min: 0, max: 1, step: 0.01, def: 0, fmt: pct, title: 'Record-surface pops, clicks and scratches while playing.' },
    ] },
  ],
  harmony: [
    { title: 'Reverb', controls: [
      ...REVERB_COMMON,
      { key: 'reverbAmount', kind: 'range', label: 'Reverb amount', min: 0, max: 1, step: 0.01, def: 0, fmt: amount },
      { key: 'reverbTone', kind: 'range', label: 'Reverb tone', min: 500, max: 12000, step: 100, def: 6500, fmt: khz },
    ] },
    { title: 'Delay', controls: [
      { key: 'delayAmount', kind: 'range', label: 'Delay amount', min: 0, max: 1, step: 0.01, def: 0, fmt: amount },
      { key: 'delayTime', kind: 'range', label: 'Delay time', min: 0.06, max: 1, step: 0.01, def: 0.32, fmt: ms },
      { key: 'delayFeedback', kind: 'range', label: 'Delay feedback', min: 0, max: 0.7, step: 0.01, def: 0.35, fmt: pct },
    ] },
  ],
};

let styled = false;
export function loadMixStyles() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = assetUrl('./mix.css');
  document.head.append(link);
}

function presetOptions(type) {
  return [['', 'Custom'], ...presetsFor(type).map((p) => [p.name, p.name])];
}
function fill(select, options) {
  select.replaceChildren(...options.map(([value, text]) => { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; }));
}

export function mountMix(host, app = 'rhythm') {
  loadMixStyles();
  const rhythm = app === 'rhythm';
  const root = document.createElement('div');
  root.className = `mix-panel mix-${app}`;
  const controls = new Map(), specs = new Map();
  for (const group of SCHEMAS[app]) {
    const section = document.createElement('section');
    section.className = 'mix-group';
    section.innerHTML = '<h3></h3><div class="mix-controls"></div>';
    section.querySelector('h3').textContent = group.title;
    const grid = section.querySelector('.mix-controls');
    for (const spec of group.controls) {
      const label = document.createElement('label');
      label.className = spec.kind === 'check' ? 'mix-control check-control' : 'mix-control';
      if (spec.title) label.title = spec.title;
      let input;
      if (spec.kind === 'select') {
        input = document.createElement('select');
        fill(input, spec.options || presetOptions('room'));
      } else {
        input = document.createElement('input');
        input.type = spec.kind === 'check' ? 'checkbox' : 'range';
        if (spec.kind === 'range') { input.min = spec.min; input.max = spec.max; input.step = spec.step; }
      }
      if (rhythm) input.id = spec.key; else input.dataset.effect = spec.key;
      input.dataset.mixKey = spec.key;
      input.setAttribute('aria-label', spec.label);
      const out = document.createElement('output');
      if (spec.kind === 'range' && rhythm) out.id = `${spec.key}-value`;
      if (spec.kind === 'check') label.append(input, ` ${spec.label}`);
      else {
        label.append(`${spec.label} `);
        if (spec.kind === 'select') label.append(input);
        else if (rhythm) label.append(out, input);
        else label.append(input, out);
      }
      if (spec.kind === 'range') {
        const sync = () => { out.textContent = spec.fmt(Number(input.value)); input.style.setProperty('--fill', `${((input.value - spec.min) / (spec.max - spec.min)) * 100}%`); };
        input.addEventListener('input', sync);
        input.mixSync = sync;
      }
      controls.set(spec.key, input); specs.set(spec.key, spec);
      grid.append(label);
    }
    root.append(section);
  }

  const type = controls.get('reverbType'), preset = controls.get('reverbPreset'), decay = controls.get('reverbDecay');
  const refreshPresets = (selected = '') => { fill(preset, presetOptions(type.value)); preset.value = selected; };
  refreshPresets();
  type.addEventListener('change', () => refreshPresets());
  // Choosing a preset writes its type and decay through the ordinary controls so every listener sees real edits.
  preset.addEventListener('change', () => {
    const settings = presetSettings(preset.value);
    if (!settings) return;
    const wanted = preset.value;
    if (type.value !== settings.reverbType) { type.value = settings.reverbType; type.dispatchEvent(new Event('change', { bubbles: true })); }
    refreshPresets(wanted);
    decay.value = String(settings.reverbDecay); decay.dispatchEvent(new Event('input', { bubbles: true }));
  });

  host.append(root);
  const api = {
    root, controls, specs,
    // Applies stored values to the controls without firing events.
    setValues(values) {
      const v = { ...Object.fromEntries([...specs].map(([k, s]) => [k, s.def])), ...values };
      if (REVERB_TYPES.includes(v.reverbType)) type.value = v.reverbType;
      refreshPresets(v.reverbPreset || '');
      for (const [key, input] of controls) {
        if (key === 'reverbType' || key === 'reverbPreset') continue;
        if (input.type === 'checkbox') input.checked = !!v[key]; else input.value = String(v[key]);
        input.mixSync?.();
      }
    },
    values() {
      const out = {};
      for (const [key, input] of controls) out[key] = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
      return out;
    },
  };
  api.setValues({});
  return api;
}

// Sets one control from outside (the Mix tab) and fires the events the owning app listens to.
export function applyControl(mix, key, value) {
  const input = mix.controls.get(key);
  if (!input) return false;
  if (input.type === 'checkbox') { input.checked = !!value; input.dispatchEvent(new Event('change', { bubbles: true })); }
  else if (input.tagName === 'SELECT') {
    if (key === 'reverbPreset' && value) { input.value = String(value); input.dispatchEvent(new Event('change', { bubbles: true })); return true; }
    input.value = String(value);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } else { input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true })); }
  return true;
}

// Where the Mix tab lives relative to the page that opens it (published: /studio/, repo checkout: /KIIN-studio/).
export function mixPageUrl(app) {
  // Dev serves the repo root, so shared/ sits at the web root; published copies nest it under the site.
  const dev = new URL(import.meta.url).pathname.startsWith('/shared/');
  const base = dev ? '../KIIN-studio/' : app === 'rhythm' ? './studio/' : '../studio/';
  return new URL(`${base}mix.html${version}`, location.href).href;
}

// The in-page sheet: an overlay dialog holding the panel. The app wires its handlers to the controls.
export function createMixSheet(app = 'rhythm', { title = 'KIIN / Mix' } = {}) {
  loadMixStyles();
  const overlay = document.createElement('div');
  overlay.className = 'mix-sheet'; overlay.hidden = true;
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-labelledby', 'mix-heading');
  overlay.innerHTML = '<div class="mix-card"><header><strong id="mix-heading"></strong><a class="mix-tab-link" target="_blank" rel="noopener">Open in a tab</a><button type="button" class="mix-close" aria-label="Close Mix" title="Close Mix">Close</button></header><div class="mix-body"></div></div>';
  overlay.querySelector('strong').textContent = title;
  overlay.querySelector('.mix-tab-link').href = mixPageUrl(app);
  document.body.append(overlay);
  const mix = mountMix(overlay.querySelector('.mix-body'), app);
  let opener = null;
  const sheet = {
    mix, root: overlay,
    get isOpen() { return !overlay.hidden; },
    open(trigger) { opener = trigger || document.activeElement; overlay.hidden = false; overlay.querySelector('.mix-close').focus({ preventScroll: true }); },
    close() { overlay.hidden = true; opener?.focus?.({ preventScroll: true }); },
  };
  overlay.querySelector('.mix-close').addEventListener('click', () => sheet.close());
  overlay.addEventListener('pointerdown', (event) => { if (event.target === overlay) sheet.close(); });
  overlay.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); sheet.close(); } });
  return sheet;
}
