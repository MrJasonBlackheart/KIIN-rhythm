import { TH_PATTERNS, ROLES, LAID_BACK_MS, FILL_ROLES, FILL_LIMITS, builtinFills } from './triphop.js?v=980d7b2';
import { STYLES, createStylePhrase, generateStyleBar, starterVelocity } from './patterns.js?v=980d7b2';
export { STYLES } from './patterns.js?v=980d7b2';

export const STEPS = 16;
export const MAX_BARS = 16;
export const PATTERNS = 4;
export const GRIDS = [4, 8, 16, 32, 64];
export const MAX_DURATION = 128;
// The first three are the original effects. The rest are additive and neutral (off) so older projects sound unchanged.
export const DEFAULT_EFFECTS = { reverbDecay: 1.5, delayTime: 0.25, delayFeedback: 0.35, reverbType: 'room', delayDark: 0, crush: 0, noise: 0, vinyl: 0, tapeSat: 0, tapeWow: 0, limiter: false };
export const EFFECT_SLIDERS = ['delayDark', 'crush', 'noise', 'vinyl', 'tapeSat', 'tapeWow'];
export const AUTOMATION_PARAMS = ['volume', 'pan', 'reverb', 'delay'];
export const MAX_AUTOMATION_POINTS = 512;
export const taper = value => (value / 100) ** 2;
// Recorded parameter changes are points {t, v} (loop beat, 0-100). Between points the value is interpolated; outside it holds.
export function automationValue(points, beat) {
  if (!points?.length) return null;
  if (beat <= points[0].t) return points[0].v;
  for (let i = 1; i < points.length; i++) {
    if (beat <= points[i].t) {
      const a = points[i - 1], b = points[i];
      return b.t === a.t ? b.v : a.v + (b.v - a.v) * (beat - a.t) / (b.t - a.t);
    }
  }
  return points[points.length - 1].v;
}
export const trackParam = (track, param, beat) => {
  const recorded = beat === undefined ? null : automationValue(track.automation?.[param], ((beat % (track.bars * 4)) + track.bars * 4) % (track.bars * 4));
  return recorded ?? track[param] ?? (param === 'volume' ? 100 : param === 'pan' ? 50 : 0);
};
export const effectAmount = (track, note, effect, beat) => (note[effect] ?? trackParam(track, effect, beat)) / 100;
export const hasAutomation = track => AUTOMATION_PARAMS.some(param => track.automation?.[param]?.length);
// Overdub: points between the previous and current write positions are replaced (wrapping at the loop end).
export function writeAutomation(track, param, beat, value, previousBeat = null) {
  const loop = track.bars * 4, here = ((beat % loop) + loop) % loop;
  const automation = (track.automation ||= {});
  let points = automation[param] || [];
  const inSpan = previousBeat === null ? t => Math.abs(t - here) < 0.02
    : (() => {
      const from = ((previousBeat % loop) + loop) % loop;
      return from <= here ? t => t > from && t <= here : t => t > from || t <= here;
    })();
  points = points.filter(point => !inSpan(point.t));
  points.push({ t: Number(here.toFixed(4)), v: Math.round(clamp(value, 0, 100) * 10) / 10 });
  points.sort((a, b) => a.t - b.t);
  if (points.length > MAX_AUTOMATION_POINTS) points = points.filter((_, index) => index % 2 === 0 || index === points.length - 1);
  automation[param] = points;
}
export function clearAutomation(track) { track.automation = {}; }
export const gridInterval = state => 4 / state.grid;
export const selectionUnits = state => state.selectionResolution;
export const KITS = ['707', '808', '909', 'grit'];
export const VOICES = [
  { id: 'kick', name: 'Kick', note: 'Deep & round', pitch: 36, duration: 2, hits: [0, 8, 10] },
  { id: 'snare', name: 'Snare', note: 'The backbeat', pitch: 38, duration: 1, hits: [4, 12] },
  { id: 'clap', name: 'Clap', note: 'A little warmth', pitch: 39, duration: 1, hits: [12] },
  { id: 'closed-hat', name: 'Closed hat', note: 'Keep it moving', pitch: 42, duration: 0.25, hits: [0, 2, 4, 6, 8, 10, 12, 14] },
  { id: 'open-hat', name: 'Open hat', note: 'Room to breathe', pitch: 46, duration: 1.5, hits: [6, 14] },
  { id: 'low-tom', name: 'Low tom', note: 'Low-end color', pitch: 45, duration: 1.5, hits: [11] },
  { id: 'rim', name: 'Rim', note: 'A dry accent', pitch: 37, duration: 0.25, hits: [2, 10] },
  { id: 'shaker', name: 'Shaker', note: 'Soft texture', pitch: 70, duration: 0.375, hits: [3, 7, 11, 15] },
  { id: 'rev-swell', name: 'Reverse swell', note: 'Rising wash', pitch: 60, duration: 1, hits: [], extraOnly: true },
];
export const MAX_TRACKS = 16;
export const MAX_EXTRA_NAME = 24;
const trackTargets = id => ['reverb', 'delay', 'volume', 'pan', 'mute', 'solo', 'pad'].map(control => `track:${id}:${control}`);
export const midiTargets = (ids, fillIds = builtinFills().map(fill => fill.id)) => ['tempo', 'swing', 'humanize', 'reverbDecay', 'delayTime', 'delayFeedback', ...EFFECT_SLIDERS, 'master', 'play', ...ids.flatMap(trackTargets), ...fillIds.map(id => `fill:${id}`)];
export const MIDI_TARGETS = midiTargets(VOICES.map(voice => voice.id));
export const fillLibrary = state => [...builtinFills(), ...(state.fills || [])];
// Added tracks carry a base `voice` (sound, pitch, random patterns) and a `name`; built-in rows use their own id.
export const voiceOf = track => VOICES.find(voice => voice.id === (track.voice || track.id));
export const trackName = track => track.name || voiceOf(track).name;
export const isExtraTrack = track => Boolean(track.voice);
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
let nextId = 0;
export const uid = () => globalThis.crypto?.randomUUID?.() || `note-${Date.now().toString(36)}-${++nextId}-${Math.random().toString(36).slice(2, 10)}`;

export const TRACK_DEFAULTS = { tune: 0, decay: 100, swingAmt: 100, offset: 0 };
export const MICRO_MS = 30, FLAM_MS = 24, FLAM_VELOCITY = 0.55;
const msToBeats = (state, ms) => ms / 1000 * state.tempo / 60;

export function makeNote(track, time, values = {}) {
  const voice = voiceOf(track);
  return { id: uid(), time, pitch: voice.pitch, velocity: 100, duration: voice.duration, ...values };
}

export function createState(random = Math.random, { blank = false } = {}) {
  return {
    tempo: 108, locked: true, kit: '808', style: 'Default', swing: 0, humanize: 0, seed: 78213,
    snap: true, grid: 16, selectionResolution: 16, midiOutput: '', exportBars: 16, master: 100,
    effects: { ...DEFAULT_EFFECTS }, midiBindings: [],
    fills: [], autoFill: { every: 0, fillId: 'FL-01' },
    tracks: VOICES.filter(voice => !voice.extraOnly).map((voice, index) => {
      const track = {
        id: voice.id, bars: 1, editBar: 0, selectedSteps: [], selectedNotes: [], kit: 'global', muted: false, soloed: false,
        channel: index + 1, output: 'global', sample: null, useSample: false, reverb: 0, delay: 0, volume: 100, pan: 50, ...TRACK_DEFAULTS, automation: {}, notes: [], controllers: [],
      };
      if (!blank) for (let bar = 0; bar < MAX_BARS; bar++) {
        for (const step of voice.hits) track.notes.push(makeNote(track, bar * 4 + step / 4, { velocity: starterVelocity(voice.id, step, bar, random) }));
      }
      return track;
    }),
    pattern: 0, patterns: Array(PATTERNS).fill(null),
  };
}

export function renameTrack(track, name) {
  const voice = voiceOf(track), text = cleanName(name, voice);
  if (isExtraTrack(track)) track.name = text;
  else if (text === voice.name) delete track.name;
  else track.name = text;
  return trackName(track);
}

function cleanName(name, voice) {
  const text = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_EXTRA_NAME);
  return text || voice.name;
}

export function addTrack(state, voiceId, name, random = Math.random) {
  const voice = VOICES.find(item => item.id === voiceId);
  if (!voice) throw new RangeError('Choose a drum sound for the new track.');
  if (state.tracks.length >= MAX_TRACKS) throw new RangeError(`A project can have at most ${MAX_TRACKS} tracks.`);
  let n = 1;
  while (state.tracks.some(track => track.id === `extra-${n}`)) n++;
  const track = {
    id: `extra-${n}`, voice: voice.id, name: cleanName(name, voice), bars: state.locked ? state.tracks[0].bars : 1, editBar: 0,
    selectedSteps: [], selectedNotes: [], kit: 'global', muted: false, soloed: false,
    channel: state.tracks.length % 16 + 1, output: 'global', sample: null, useSample: false, reverb: 0, delay: 0, volume: 100, pan: 50, ...TRACK_DEFAULTS, automation: {}, notes: [], controllers: [],
  };
  state.tracks.push(track);
  return track;
}

export function removeTrack(state, id) {
  const index = state.tracks.findIndex(track => track.id === id);
  if (index < 0) throw new RangeError('That track does not exist.');
  if (state.tracks.length <= 1) throw new RangeError('A project needs at least one track.');
  const [removed] = state.tracks.splice(index, 1);
  const targets = new Set(trackTargets(id));
  state.midiBindings = state.midiBindings.filter(binding => !targets.has(binding.target));
  return removed;
}

function assertBars(bars) {
  if (!Number.isInteger(bars) || bars < 1 || bars > MAX_BARS) throw new RangeError('Choose a whole number of bars from 1 to 16.');
}

export function setLength(state, index, bars) {
  assertBars(bars);
  if (!state.tracks[index]) throw new RangeError('Unknown percussion row.');
  for (const track of state.locked ? state.tracks : [state.tracks[index]]) {
    track.bars = bars;
    track.editBar = Math.min(track.editBar, bars - 1);
    track.selectedSteps = track.selectedSteps.filter(step => step < bars * selectionUnits(state));
    track.selectedNotes = track.selectedNotes.filter(id => track.notes.some(note => note.id === id && note.time < bars * 4));
  }
}

// Patterns: the active pattern lives in state.tracks; the other slots hold per-track snapshots of the editable
// pattern data (notes, loop length, automation, controllers). Everything else is project-wide.
const PATTERN_FIELDS = ['bars', 'editBar', 'selectedSteps', 'selectedNotes', 'notes', 'controllers', 'automation'];
const emptyPatternData = bars => ({ bars, editBar: 0, selectedSteps: [], selectedNotes: [], notes: [], controllers: [], automation: {} });
const patternData = track => structuredClone(Object.fromEntries(PATTERN_FIELDS.map(field => [field, track[field]])));
export function switchPattern(state, index) {
  if (!Number.isInteger(index) || index < 0 || index >= PATTERNS) throw new RangeError(`Choose a pattern from 1 to ${PATTERNS}.`);
  state.patterns ||= Array(PATTERNS).fill(null);
  state.pattern ??= 0;
  if (index === state.pattern) return false;
  state.patterns[state.pattern] = Object.fromEntries(state.tracks.map(track => [track.id, patternData(track)]));
  const next = state.patterns[index];
  state.patterns[index] = null;
  const bars = state.locked ? Object.values(next || {})[0]?.bars ?? 1 : 1;
  for (const track of state.tracks) Object.assign(track, next?.[track.id] ? structuredClone(next[track.id]) : emptyPatternData(next?.[track.id]?.bars ?? bars));
  state.pattern = index;
  if (state.locked && state.tracks.some(track => track.bars !== state.tracks[0].bars)) setLength(state, 0, state.tracks[0].bars);
  return true;
}

// Copies pattern `from` over pattern `to` (either may be the active one).
export function clonePattern(state, from, to) {
  for (const index of [from, to]) if (!Number.isInteger(index) || index < 0 || index >= PATTERNS) throw new RangeError(`Choose a pattern from 1 to ${PATTERNS}.`);
  state.patterns ||= Array(PATTERNS).fill(null);
  state.pattern ??= 0;
  if (from === to) return false;
  const source = from === state.pattern ? Object.fromEntries(state.tracks.map(track => [track.id, patternData(track)])) : structuredClone(state.patterns[from]);
  if (to === state.pattern) {
    for (const track of state.tracks) Object.assign(track, source?.[track.id] ? structuredClone(source[track.id]) : emptyPatternData(1));
    if (state.locked && state.tracks.some(track => track.bars !== state.tracks[0].bars)) setLength(state, 0, state.tracks[0].bars);
  } else state.patterns[to] = source;
  return true;
}

export function setLocked(state, locked) {
  state.locked = Boolean(locked);
  if (state.locked && state.tracks.some(track => track.bars !== state.tracks[0].bars)) setLength(state, 0, state.tracks[0].bars);
}

export function positionAt(track, tick) {
  const local = tick % (track.bars * STEPS);
  return { bar: Math.floor(local / STEPS), step: local % STEPS };
}

export function notesInBar(track, bar) {
  return track.notes.filter(note => Math.floor(note.time / 4) === bar).sort((a, b) => a.time - b.time);
}

export function setNoteTime(state, track, note, time, snap = state.snap) {
  const previous = note.time, interval = gridInterval(state);
  const value = snap ? Math.round(time / interval) * interval : time;
  note.time = clamp(value, 0, track.bars * 4 - (snap ? interval : 0.001));
  moveSelectedPosition(state, track, note, previous);
}

export const noteStep = (note, resolution = STEPS) => Math.floor(note.time * resolution / 4);

export function setGrid(state, grid) {
  if (!GRIDS.includes(grid)) throw new RangeError('Choose a 1/4, 1/8, 1/16, 1/32 or 1/64 grid.');
  if (grid > selectionUnits(state)) {
    const factor = grid / selectionUnits(state);
    for (const track of state.tracks) track.selectedSteps = track.selectedSteps.flatMap(step => Array.from({ length: factor }, (_, offset) => step * factor + offset));
    state.selectionResolution = grid;
  }
  state.grid = grid;
}

function moveSelectedPosition(state, track, note, previous) {
  if (!track.selectedNotes.includes(note.id)) return;
  const units = selectionUnits(state), from = noteStep({ time: previous }, units), to = noteStep(note, units);
  const positions = new Set(track.selectedSteps);
  if (from !== to && !track.notes.some(other => other.id !== note.id && track.selectedNotes.includes(other.id) && noteStep(other, units) === from)) positions.delete(from);
  positions.add(to);
  track.selectedSteps = [...positions].sort((a, b) => a - b);
}

export function resizeNote(state, track, note, edge, time) {
  if (!['start', 'end'].includes(edge) || !Number.isFinite(time)) throw new RangeError('Choose a valid note edge and time.');
  const interval = gridInterval(state), value = state.snap ? Math.round(time / interval) * interval : time;
  const previous = note.time, end = note.time + note.duration;
  if (edge === 'start') {
    note.time = clamp(value, Math.max(0, end - MAX_DURATION), Math.min(end - 0.01, track.bars * 4 - 0.001));
    note.duration = Math.max(0.01, end - note.time);
    moveSelectedPosition(state, track, note, previous);
  } else {
    note.duration = clamp(value - note.time, 0.01, Math.min(MAX_DURATION, Math.max(0.01, track.bars * 4 - note.time)));
  }
}

export function selectNote(state, index, id, selected) {
  const track = state.tracks[index], note = track?.notes.find(note => note.id === id && note.time < track.bars * 4);
  if (!note || typeof selected !== 'boolean') throw new RangeError('Choose a note inside an active loop.');
  const ids = new Set(track.selectedNotes), position = noteStep(note, selectionUnits(state));
  if (selected) ids.add(id); else ids.delete(id);
  track.selectedNotes = [...ids];
  const positions = new Set(track.selectedSteps);
  if (selected) positions.add(position);
  else if (!track.notes.some(other => ids.has(other.id) && noteStep(other, selectionUnits(state)) === position)) positions.delete(position);
  track.selectedSteps = [...positions].sort((a, b) => a - b);
}

export function tieGroups(state) {
  return state.tracks.flatMap((track, index) => {
    const groups = new Map();
    for (const note of track.notes) if (track.selectedNotes.includes(note.id) && note.time < track.bars * 4) {
      if (!groups.has(note.pitch)) groups.set(note.pitch, []);
      groups.get(note.pitch).push(note);
    }
    return [...groups.values()].filter(notes => notes.length >= 2).map(notes => {
      notes.sort((a, b) => a.time - b.time);
      return { index, notes, duration: Math.max(...notes.map(note => note.time + note.duration)) - notes[0].time };
    }).filter(group => group.duration <= MAX_DURATION);
  });
}

export function tieSelectedNotes(state) {
  const groups = tieGroups(state);
  if (!groups.length) throw new Error('Select at least two same-pitch notes on a track, spanning no more than 128 beats.');
  for (const { index, notes, duration } of groups) {
    const track = state.tracks[index], removed = new Set(notes.slice(1).map(note => note.id));
    notes[0].duration = duration;
    track.notes = track.notes.filter(note => !removed.has(note.id));
    track.selectedNotes = track.selectedNotes.filter(id => !removed.has(id));
  }
  return groups;
}

export const isTrackAudible = (state, track) => !track.muted && (!state.tracks.some(row => row.soloed) || Boolean(track.soloed));

export function setStepSelection(state, index, positions, selected) {
  const track = state.tracks[index];
  if (!track || !Array.isArray(positions) || !positions.every(step => Number.isInteger(step) && step >= 0 && step < track.bars * selectionUnits(state)) || typeof selected !== 'boolean') throw new RangeError('Choose steps inside an active loop.');
  const steps = new Set(track.selectedSteps);
  for (const step of positions) {
    if (selected) steps.add(step);
    else steps.delete(step);
  }
  track.selectedSteps = [...steps].sort((a, b) => a - b);
  const ids = new Set(track.selectedNotes);
  for (const note of track.notes) if (note.time < track.bars * 4 && positions.includes(noteStep(note, selectionUnits(state)))) {
    if (selected) ids.add(note.id); else ids.delete(note.id);
  }
  track.selectedNotes = [...ids];
}

export function selectStep(state, index, step) {
  const track = state.tracks[index];
  if (!track || !Number.isInteger(step) || step < 0 || step >= track.bars * selectionUnits(state)) throw new RangeError('Choose a step inside an active loop.');
  setStepSelection(state, index, [step], !track.selectedSteps.includes(step));
}

export function selectedInBar(track, bar, resolution = STEPS) {
  return track.selectedSteps.filter(step => Math.floor(step / resolution) === bar).length;
}

export function selectBars(state, targets) {
  for (const { index, bar } of targets) {
    if (!state.tracks[index] || !Number.isInteger(bar) || bar < 0 || bar >= state.tracks[index].bars) throw new RangeError('Choose a bar inside an active loop.');
  }
  const units = selectionUnits(state);
  const remove = targets.every(({ index, bar }) => selectedInBar(state.tracks[index], bar, units) === units);
  for (const { index, bar } of targets) {
    setStepSelection(state, index, Array.from({ length: units }, (_, step) => bar * units + step), !remove);
  }
}

export function selectBar(state, bar, index = null) {
  if (!Number.isInteger(bar) || bar < 0 || bar >= MAX_BARS || (index !== null && !state.tracks[index])) throw new RangeError('Choose a valid row and bar.');
  const targets = state.tracks.flatMap((track, i) => (index === null || i === index) && bar < track.bars ? [{ index: i, bar }] : []);
  selectBars(state, targets);
}

export function selectionCount(state) {
  return state.tracks.reduce((count, track) => count + track.selectedSteps.length, 0);
}

export function randomize(state, random = Math.random) {
  const units = selectionUnits(state);
  const selectedOnly = selectionCount(state) > 0;
  const targetsByTrack = state.tracks.map(track => selectedOnly ? track.selectedSteps : Array.from({ length: track.bars * units }, (_, step) => step));
  if (!STYLES.includes(state.style)) throw new Error('Choose a supported randomization style.');
  const phrase = createStylePhrase(random);
  const bars = [...new Set(targetsByTrack.flatMap(steps => steps.map(step => Math.floor(step / units))))].sort((a, b) => a - b);
  const patterns = new Map(bars.map(bar => [bar, generateStyleBar(state.style, bar, phrase, random)]));
  const updates = [];
  for (const [index, track] of state.tracks.entries()) {
    const positions = targetsByTrack[index];
    if (!positions.length) continue;
    const targets = new Set(positions);
    const notes = track.notes.filter(note => !targets.has(noteStep(note, units)));
    for (const position of positions) {
      const step = Math.floor(position * STEPS / units);
      const sourceStart = Math.floor(position / (units / STEPS)) * (units / STEPS);
      if (Array.from({ length: position - sourceStart }, (_, offset) => sourceStart + offset).some(position => targets.has(position))) continue;
      const velocity = patterns.get(Math.floor(position / units))[voiceOf(track).id][step % STEPS];
      if (velocity) notes.push(makeNote(track, position * 4 / units, { velocity }));
    }
    if (notes.length > 4096) throw new Error('Randomization would exceed 4096 notes in a row. Remove some notes first. Nothing was changed.');
    updates.push({ track, notes });
  }
  for (const { track, notes } of updates) {
    track.notes = notes;
    track.selectedNotes = notes.filter(note => track.selectedSteps.includes(noteStep(note, units))).map(note => note.id);
  }
  return [...new Set(phrase.notices || [])];
}

// Writes a Trip Hop pattern to every active bar of the matching tracks and applies its tempo and swing.
export function applyTripHopPattern(state, id) {
  const pattern = TH_PATTERNS.find(item => item.id === id);
  if (!pattern) throw new Error('Choose one of the six Trip Hop patterns.');
  const tracks = new Map(state.tracks.filter(track => !isExtraTrack(track)).map(track => [track.id, track]));
  for (const track of tracks.values()) track.notes = [];
  for (const [role, velocities] of Object.entries(pattern.tracks)) {
    const track = tracks.get(ROLES[role].voice);
    if (!track) continue;
    for (let bar = 0; bar < track.bars; bar++) velocities.forEach((velocity, step) => {
      if (!velocity) return;
      const base = voiceOf(track).pitch, note = makeNote(track, bar * 4 + step / 4, { velocity, pitch: base + ROLES[role].pitch });
      track.notes.push(note);
    });
    track.selectedSteps = []; track.selectedNotes = [];
  }
  state.tempo = pattern.bpm;
  state.swing = Math.round((pattern.swing - 0.5) * 100);
  applyTripHopTiming(state, pattern.timing);
  return pattern;
}

// Laid-back per-track offsets (ms) from the Trip Hop spec, applied after swing.
export function applyTripHopTiming(state, overrides = {}) {
  const byVoice = { kick: 'kick', snare: 'snare', rim: 'rim', 'closed-hat': 'hat_c', 'open-hat': 'hat_o', shaker: 'shaker', 'low-tom': 'tom_lo' };
  for (const track of state.tracks) {
    const role = byVoice[voiceOf(track).id];
    if (role) track.offset = overrides[role] ?? LAID_BACK_MS[role] ?? 0;
  }
}

// Humanize jitter must not move a hit across the ghost (<46) / audible zone boundary.
const zoneSafe = (original, value) => { const v = clamp(value, 1, 127); return (original >= 46) === (v >= 46) ? v : original >= 46 ? 46 : 45; };

function noiseFor(seed, key) {
  let hash = seed >>> 0;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507) >>> 0;
  return (hash >>> 0) / 4294967296;
}

export function renderedNoteTime(state, track, note, cycle) {
  const loop = track.bars * 4, key = `${note.id}:${cycle}`;
  const swing = Math.floor(Math.round(note.time * 4) / 2) % 2 ? state.swing / 200 * (track.swingAmt ?? 100) / 100 : 0;
  const jitter = (noiseFor(state.seed, key) * 2 - 1) * state.humanize / 100 * 0.075;
  const shift = msToBeats(state, (note.micro || 0) + (track.offset || 0));
  return cycle * loop + clamp(note.time + swing + jitter + shift, 0, loop - 0.00001);
}

// The same deterministic rendering feeds live sound, MIDI, and offline exports.
export function eventsInRange(state, from, to, tracks = state.tracks, manualFills = []) {
  let events = [];
  for (const track of tracks) {
    const loop = track.bars * 4;
    for (let cycle = Math.max(0, Math.floor(from / loop)); cycle <= Math.floor(to / loop); cycle++) {
      for (const note of track.notes) {
        if (note.time >= loop) continue;
        const key = `${note.id}:${cycle}`;
        if (note.prob !== undefined && noiseFor(state.seed + 2, key) * 100 >= note.prob) continue;
        const time = renderedNoteTime(state, track, note, cycle);
        const grace = note.flam ? time - msToBeats(state, FLAM_MS) : null;
        const main = time >= from && time < to, early = grace !== null && grace >= from && grace < to;
        if (!main && !early) continue;
        const { micro, prob, flam, ...base } = note;
        const velocity = zoneSafe(note.velocity, Math.round(note.velocity + (noiseFor(state.seed + 1, key) * 2 - 1) * state.humanize / 10));
        const common = { ...base, trackId: track.id, kind: 'note', level: taper(trackParam(track, 'volume', note.time)), pan: (trackParam(track, 'pan', note.time) - 50) / 50 };
        if (main) events.push({ ...common, time, token: key, velocity });
        if (early) events.push({ ...common, time: grace, token: `${key}:flam`, velocity: clamp(Math.round(velocity * FLAM_VELOCITY), 1, 127), duration: Math.min(base.duration, 0.1) });
        if (events.length > 100000) throw new Error('This range exceeds 100,000 rendered events. Shorten it or reduce note/controller density.');
      }
      for (const controller of track.controllers) {
        const time = cycle * loop + controller.time;
        if (controller.time < loop && time >= from && time < to) {
          events.push({ ...controller, time, trackId: track.id, token: `${controller.id}:${cycle}` });
          if (events.length > 100000) throw new Error('This range exceeds 100,000 rendered events. Shorten it or reduce note/controller density.');
        }
      }
    }
  }
  const instances = [...manualFills, ...autoFillInstances(state, from, to, manualFills)];
  if (instances.length) events = applyFills(state, events, instances, tracks, from, to);
  return events.sort((a, b) => a.time - b.time || (a.kind === 'note' ? 1 : -1));
}

// A single bar of a track as a one-bar loop (bar-relative times), used by loop-bar playback.
export function loopView(track, bar) {
  const offset = bar * 4, inBar = time => time >= offset && time < offset + 4;
  const automation = Object.fromEntries(Object.entries(track.automation || {}).map(([param, points]) => [param, points.map(point => ({ ...point, t: point.t - offset }))]));
  return {
    ...track, bars: 1, editBar: 0, automation,
    notes: track.notes.filter(note => inBar(note.time)).map(note => ({ ...note, time: note.time - offset })),
    controllers: track.controllers.filter(event => inBar(event.time)).map(event => ({ ...event, time: event.time - offset })),
  };
}

// A playback plan is a list of segments on the playback timeline, each starting on a bar boundary:
// { start } plays normally, { start, loop: {trackId: bar} } repeats one bar per track, and
// { start, shift: {trackId: beats} } resumes the sequence from a chosen source position.
export function planEvents(state, from, to, tracks, fills, plan) {
  if (!plan?.length) return eventsInRange(state, from, to, tracks, fills);
  const events = [];
  plan.forEach((segment, index) => {
    const a = Math.max(from, segment.start), b = Math.min(to, plan[index + 1]?.start ?? Infinity);
    if (b <= a) return;
    if (!segment.loop && !segment.shift) { events.push(...eventsInRange(state, a, b, tracks, fills)); return; }
    const prefix = `p${segment.id}:`;
    if (segment.loop) {
      const view = track => segment.loop[track.id] === undefined ? track : loopView(track, segment.loop[track.id]);
      const viewState = { ...state, tracks: state.tracks.map(view) };
      for (const event of eventsInRange(viewState, a, b, tracks.map(view), fills)) events.push({ ...event, token: prefix + event.token });
      return;
    }
    for (const track of tracks) {
      const shift = segment.shift[track.id] ?? 0;
      for (const event of eventsInRange(state, a + shift, b + shift, [track], fills.map(item => ({ ...item, start: item.start + shift })))) {
        events.push({ ...event, time: event.time - shift, token: prefix + event.token });
      }
    }
  });
  return events.sort((a, b) => a.time - b.time || (a.kind === 'note' ? 1 : -1));
}

// Maps a playback beat to the beat of the track's own pattern that is sounding there.
export function planSource(plan, track, beat) {
  const segment = plan?.findLast(item => item.start <= beat);
  if (segment?.loop?.[track.id] !== undefined) return segment.loop[track.id] * 4 + (((beat - segment.start) % 4) + 4) % 4;
  if (segment?.shift) return beat + (segment.shift[track.id] ?? 0);
  return beat;
}

// Fills are rendered on top of the pattern and never written into note arrays.
export function fillTrack(state, role) {
  const { voice, lane } = ROLES[role];
  return (lane && state.tracks.find(track => track.voice === voice && track.name === lane)) || state.tracks.find(track => track.id === voice) || null;
}

// Adds the lanes a fill needs (toms, reverse swell) when the 16-track limit allows. Returns the new track names.
export function ensureFillTracks(state, fill) {
  const added = [];
  for (const role of new Set(fill.hits.map(hit => hit.role))) {
    const { voice, lane } = ROLES[role];
    if (!lane || state.tracks.some(track => track.voice === voice && track.name === lane)) continue;
    if (state.tracks.length >= MAX_TRACKS) continue;
    added.push(addTrack(state, voice, lane).name);
  }
  return added;
}

export function autoFillInstances(state, from, to, manual = []) {
  const every = state.autoFill?.every;
  if (!every) return [];
  const fill = fillLibrary(state).find(item => item.id === state.autoFill.fillId);
  if (!fill) return [];
  const instances = [];
  for (let bar = Math.max(0, Math.floor(from / 4) - 1); bar <= Math.floor(to / 4); bar++) {
    if ((bar + 1) % every === 0 && !manual.some(item => item.start === bar * 4)) instances.push({ fill, start: bar * 4 });
  }
  return instances;
}

function applyFills(state, events, instances, tracks, from, to) {
  const included = new Set(tracks.map(track => track.id));
  const kick = fillTrack(state, 'kick');
  for (const { fill, start } of instances) {
    const begin = start + (fill.from - 1) / 4, end = start + fill.to / 4;
    const cleared = new Set(fill.clear.map(role => fillTrack(state, role)?.id).filter(Boolean));
    events = events.filter(event => !(event.kind === 'note' && cleared.has(event.trackId) && event.time >= begin && event.time < end));
    // A fill leads into the next downbeat with a slightly stronger kick.
    if (kick) for (const event of events) if (event.kind === 'note' && event.trackId === kick.id && !event.token.endsWith(':flam') && event.time >= start + 4 && event.time < start + 4.125) event.velocity = clamp(event.velocity + 5, 1, 127);
    for (const hit of fill.hits) {
      const track = fillTrack(state, hit.role);
      if (!track || !included.has(track.id)) continue;
      const loop = track.bars * 4, cycle = Math.floor(start / loop), key = `fill:${fill.id}:${start}:${hit.role}:${hit.step}`;
      const note = { id: key, time: start - cycle * loop + (hit.step - 1) / 4, micro: 0 };
      const time = renderedNoteTime(state, track, note, cycle);
      if (time < from || time >= to) continue;
      const voice = voiceOf(track);
      const velocity = zoneSafe(hit.vel, Math.round(hit.vel + (noiseFor(state.seed + 1, key) * 2 - 1) * state.humanize / 10));
      events.push({
        id: key, time, pitch: voice.pitch + ROLES[hit.role].pitch, velocity, duration: voice.duration, trackId: track.id, kind: 'note', token: key,
        level: taper(trackParam(track, 'volume', time)), pan: (trackParam(track, 'pan', time) - 50) / 50,
        ...(hit.reverb !== undefined ? { reverb: hit.reverb } : {}), ...(hit.delay !== undefined ? { delay: hit.delay } : {}),
      });
    }
  }
  return events;
}

export function validateProject(value) {
  const fail = text => { throw new Error(`Invalid project: ${text}`); };
  const number = (value, min, max, integer = false) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value));
  const string = (value, max = 200) => typeof value === 'string' && value.length <= max;
  if (value?.format !== 'bloom-rhythm' || ![2, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(value.version) || !value.state) fail('unsupported format or version.');
  const state = value.state;
  const pattern = state.pattern === undefined ? 0 : state.pattern;
  const rawPatterns = state.patterns === undefined ? Array(PATTERNS).fill(null) : state.patterns;
  if (!number(pattern, 0, PATTERNS - 1, true) || !Array.isArray(rawPatterns) || rawPatterns.length !== PATTERNS) fail('invalid patterns.');
  const bindings = state.midiBindings === undefined && value.version < 6 ? [] : state.midiBindings;
  if (!Array.isArray(state.tracks) || state.tracks.length < 1 || state.tracks.length > MAX_TRACKS) fail(`between 1 and ${MAX_TRACKS} tracks are required.`);
  const rawFills = state.fills === undefined ? [] : state.fills;
  if (!Array.isArray(rawFills) || rawFills.length > FILL_LIMITS.user) fail('invalid fills.');
  const fillIds = new Set(builtinFills().map(fill => fill.id));
  const fills = rawFills.map(fill => {
    if (!fill || !/^UF-\d{1,4}$/.test(fill.id) || fillIds.has(fill.id) || !string(fill.name, FILL_LIMITS.name) || !fill.name.trim()
      || !number(fill.from, 1, 16, true) || !number(fill.to, fill.from, 16, true)
      || !Array.isArray(fill.clear) || new Set(fill.clear).size !== fill.clear.length || !fill.clear.every(role => FILL_ROLES.includes(role))
      || !Array.isArray(fill.hits) || fill.hits.length > FILL_LIMITS.hits) fail('invalid fill.');
    fillIds.add(fill.id);
    const seen = new Set();
    const hits = fill.hits.map(hit => {
      if (!hit || !FILL_ROLES.includes(hit.role) || !number(hit.step, fill.from, fill.to, true) || !number(hit.vel, 1, 127, true)
        || (hit.reverb !== undefined && !number(hit.reverb, 0, 100)) || (hit.delay !== undefined && !number(hit.delay, 0, 100)) || seen.has(`${hit.role}:${hit.step}`)) fail('invalid fill hit.');
      seen.add(`${hit.role}:${hit.step}`);
      return { role: hit.role, step: hit.step, vel: hit.vel, ...(hit.reverb !== undefined ? { reverb: hit.reverb } : {}), ...(hit.delay !== undefined ? { delay: hit.delay } : {}) };
    });
    return { id: fill.id, name: fill.name, from: fill.from, to: fill.to, clear: [...fill.clear], hits };
  });
  const rawAuto = state.autoFill === undefined ? { every: 0, fillId: 'FL-01' } : state.autoFill;
  if (!rawAuto || ![0, 4, 8].includes(rawAuto.every) || !fillIds.has(rawAuto.fillId)) fail('invalid auto-fill.');
  const autoFill = { every: rawAuto.every, fillId: rawAuto.fillId };
  const trackIds = state.tracks.map(track => track?.id), validTargets = new Set(midiTargets(trackIds.filter(id => typeof id === 'string'), [...fillIds]));
  if (!Array.isArray(bindings) || bindings.length > validTargets.size) fail('invalid MIDI mappings.');
  const targets = new Set(), sources = new Set();
  const legacyNoise = state.effects && typeof state.effects === 'object' && state.effects.noise === undefined && state.effects.vinyl !== undefined;
  const midiBindings = bindings.map(raw => {
    const item = legacyNoise && raw?.target === 'vinyl' ? { ...raw, target: 'noise' } : raw;
    if (!item || !validTargets.has(item.target) || !string(item.inputId) || !item.inputId
      || !number(item.channel, 1, 16, true) || !['cc', 'note'].includes(item.type) || !number(item.number, 0, 127, true)) fail('invalid MIDI mapping.');
    const source = JSON.stringify([item.inputId, item.channel, item.type, item.number]);
    if (targets.has(item.target) || sources.has(source)) fail('duplicate MIDI mapping.');
    targets.add(item.target); sources.add(source);
    return { target: item.target, inputId: item.inputId, channel: item.channel, type: item.type, number: item.number };
  });
  const stored = state.effects === undefined && value.version < 5 ? DEFAULT_EFFECTS : state.effects;
  // Before Vinyl existed this slider was the hiss/crackle effect; it is now called Noise.
  const migrated = stored && typeof stored === 'object' && stored.noise === undefined && stored.vinyl !== undefined ? { ...stored, noise: stored.vinyl, vinyl: 0 } : stored;
  const effects = migrated && typeof migrated === 'object' ? { ...DEFAULT_EFFECTS, ...migrated } : migrated;
  if (!effects || !number(effects.reverbDecay, 0.1, 5) || !number(effects.delayTime, 0.05, 1) || !number(effects.delayFeedback, 0, 0.8)
    || !['room', 'plate', 'hall'].includes(effects.reverbType) || (effects.reverbPreset !== undefined && !(typeof effects.reverbPreset === 'string' && effects.reverbPreset.length <= 40)) || typeof effects.limiter !== 'boolean' || !EFFECT_SLIDERS.every(name => number(effects[name], 0, 1))) fail('invalid effects settings.');
  const style = state.style === undefined ? 'Backbeat' : state.style;
  const master = state.master === undefined ? 100 : state.master;
  if (!number(master, 0, 100)) fail('invalid master volume.');
  const grid = value.version < 4 ? 16 : state.grid;
  const resolution = value.version < 4 ? 16 : state.selectionResolution;
  if (!GRIDS.includes(grid) || ![16, 32, 64].includes(resolution) || resolution < grid) fail('invalid grid or selection resolution.');
  if (!STYLES.includes(style)) fail('invalid randomization style.');
  if (!number(state.tempo, 40, 240, true) || !KITS.includes(state.kit) || !number(state.swing, 0, 60) || !number(state.humanize, 0, 100) || !number(state.seed, 0, 4294967295, true)) fail('invalid tempo, kit, or groove.');
  if (typeof state.locked !== 'boolean' || typeof state.snap !== 'boolean' || !string(state.midiOutput) || !number(state.exportBars, 1, 64, true)) fail('invalid settings.');
    const ids = new Set();
  const tracks = state.tracks.map((track, index) => {
    const extra = typeof track?.id === 'string' && track.id.startsWith('extra-');
    if (extra ? !(typeof track.id === 'string' && /^extra-\d{1,3}$/.test(track.id) && VOICES.some(voice => voice.id === track.voice) && string(track.name, MAX_EXTRA_NAME) && track.name.trim() && trackIds.indexOf(track.id) === index)
            : !VOICES.some(voice => voice.id === track.id) || trackIds.indexOf(track.id) !== index || track.voice !== undefined || (track.name !== undefined && !(string(track.name, MAX_EXTRA_NAME) && track.name.trim() && track.name === track.name.trim()))) fail('invalid track identity.');
    if (!number(track.bars, 1, 16, true) || !number(track.editBar, 0, track.bars - 1, true) || !number(track.channel, 1, 16, true)) fail('invalid track or length.');
    if (!['global', ...KITS].includes(track.kit) || !string(track.output)) fail('invalid track kit or MIDI route.');
    let muted = track.muted === undefined ? false : track.muted;
    const soloed = track.soloed === undefined ? false : track.soloed;
    if (typeof muted !== 'boolean' || typeof soloed !== 'boolean') fail('invalid mute or solo state.');
    if (muted && soloed) muted = false;
    const sends = {};
    for (const effect of ['reverb', 'delay']) {
      sends[effect] = track[effect] === undefined && value.version < 5 ? 0 : track[effect];
      if (!number(sends[effect], 0, 100)) fail('invalid track effect amount.');
    }
    const volume = track.volume === undefined ? 100 : track.volume;
    if (!number(volume, 0, 100)) fail('invalid track volume.');
    const pan = track.pan === undefined ? 50 : track.pan;
    if (!number(pan, 0, 100)) fail('invalid track pan.');
    // v10 (additive): a stable mixer identity beside the legacy id, and a strip trim (1 = unity).
    if (track.uuid !== undefined && !(typeof track.uuid === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(track.uuid))) fail('invalid track uuid.');
    const trim = track.trim === undefined ? 1 : track.trim;
    if (!number(trim, 0, 2)) fail('invalid track trim.');
    const tweak = {};
    for (const [name, low, high, integer] of [['tune', -12, 12, true], ['decay', 20, 150, true], ['swingAmt', 0, 100, true], ['offset', -MICRO_MS, MICRO_MS, true]]) {
      tweak[name] = track[name] === undefined ? TRACK_DEFAULTS[name] : track[name];
      if (!number(tweak[name], low, high, integer)) fail(`invalid track ${name}.`);
    }
    const automation = {};
    if (track.automation !== undefined) {
      if (!track.automation || typeof track.automation !== 'object' || Array.isArray(track.automation)) fail('invalid automation.');
      for (const param of AUTOMATION_PARAMS) {
        const points = track.automation[param];
        if (points === undefined) continue;
        if (!Array.isArray(points) || points.length > MAX_AUTOMATION_POINTS || !points.every((point, i) => point && number(point.t, 0, 64) && number(point.v, 0, 100) && (i === 0 || point.t >= points[i - 1].t))) fail('invalid automation points.');
        if (points.length) automation[param] = points.map(point => ({ t: point.t, v: point.v }));
      }
    }
    let selectedSteps;
    if (value.version === 2) {
      if (!Array.isArray(track.selectedBars) || track.selectedBars.length > 16 || new Set(track.selectedBars).size !== track.selectedBars.length || !track.selectedBars.every(bar => number(bar, 0, track.bars - 1, true))) fail('invalid selected bars.');
      selectedSteps = track.selectedBars.flatMap(bar => Array.from({ length: STEPS }, (_, step) => bar * STEPS + step));
    } else {
      if (!Array.isArray(track.selectedSteps) || track.selectedSteps.length > MAX_BARS * resolution || new Set(track.selectedSteps).size !== track.selectedSteps.length || !track.selectedSteps.every(step => number(step, 0, track.bars * resolution - 1, true))) fail('invalid selected steps.');
      selectedSteps = [...track.selectedSteps];
    }
    if (!Array.isArray(track.notes) || track.notes.length > 4096 || !Array.isArray(track.controllers) || track.controllers.length > 1024) fail('too many notes or controllers.');
    const eventId = id => { if (!string(id, 80) || !id || ids.has(id)) fail('event IDs must be unique.'); ids.add(id); return id; };
    const notes = track.notes.map(note => {
      if (!number(note.time, 0, 63.99999) || !number(note.pitch, 0, 127, true) || !number(note.velocity, 1, 127, true) || !number(note.duration, 0.01, MAX_DURATION)) fail('invalid note values.');
      const overrides = {};
      for (const effect of ['reverb', 'delay']) if (note[effect] !== undefined) {
        if (!number(note[effect], 0, 100)) fail('invalid note effect amount.');
        overrides[effect] = note[effect];
      }
      if (note.prob !== undefined) { if (!number(note.prob, 0, 100, true)) fail('invalid note probability.'); if (note.prob < 100) overrides.prob = note.prob; }
      if (note.micro !== undefined) { if (!number(note.micro, -MICRO_MS, MICRO_MS, true)) fail('invalid note micro-timing.'); if (note.micro) overrides.micro = note.micro; }
      if (note.flam !== undefined) { if (typeof note.flam !== 'boolean') fail('invalid note flam.'); if (note.flam) overrides.flam = true; }
      return { id: eventId(note.id), time: note.time, pitch: note.pitch, velocity: note.velocity, duration: note.duration, ...overrides };
    });
    const selectedNotes = value.version < 4 ? notes.filter(note => selectedSteps.includes(noteStep(note))).map(note => note.id) : track.selectedNotes;
    if (!Array.isArray(selectedNotes) || selectedNotes.length > 4096 || new Set(selectedNotes).size !== selectedNotes.length || !selectedNotes.every(id => notes.some(note => note.id === id && note.time < track.bars * 4))) fail('invalid selected notes.');
    const controllers = track.controllers.map(event => {
      if (!number(event.time, 0, 63.99999) || !['cc', 'bend'].includes(event.kind) || !number(event.value, event.kind === 'cc' ? 0 : -8192, event.kind === 'cc' ? 127 : 8191, true) || (event.kind === 'cc' && !number(event.number, 0, 119, true))) fail('invalid MIDI controller.');
      return { id: eventId(event.id), time: event.time, kind: event.kind, number: event.kind === 'cc' ? event.number : 0, value: event.value };
    });
    let sample = null;
    if (track.sample !== null) {
      const item = track.sample;
      if (!item || !string(item.name, 160) || !string(item.data, 7100000) || !/^data:(audio\/[\w.+-]+|application\/octet-stream);base64,[A-Za-z0-9+/=]+$/.test(item.data)) fail('invalid custom sound.');
      sample = { name: item.name, data: item.data };
    }
    const useSample = value.version < 4 ? Boolean(sample) : track.useSample;
    if (typeof useSample !== 'boolean' || (useSample && !sample)) fail('invalid custom sound selection.');
    return { id: track.id, ...(extra ? { voice: track.voice, name: track.name } : track.name !== undefined ? { name: track.name } : {}), bars: track.bars, editBar: track.editBar, selectedSteps, selectedNotes: [...selectedNotes], kit: track.kit, muted, soloed, channel: track.channel, output: 'global', sample, useSample, ...sends, volume, pan, ...(track.uuid !== undefined ? { uuid: track.uuid } : {}), ...(trim !== 1 ? { trim } : {}), ...tweak, automation, notes, controllers };
  });
  if (state.locked && tracks.some(track => track.bars !== tracks[0].bars)) fail('locked lengths disagree.');
  const patterns = rawPatterns.map((slot, index) => {
    if (slot === null || index === pattern) return null;
    if (!slot || typeof slot !== 'object' || Array.isArray(slot)) fail('invalid pattern.');
    const firstBars = Object.values(slot)[0]?.bars;
    const view = { format: value.format, version: 11, state: { ...state, pattern: 0, patterns: undefined, tracks: state.tracks.map(raw => ({ ...raw, sample: null, useSample: false, ...(slot[raw.id] ?? emptyPatternData(state.locked && Number.isInteger(firstBars) ? firstBars : 1)) })) } };
    const checked = validateProject(view);
    return Object.fromEntries(checked.tracks.map(track => [track.id, Object.fromEntries(PATTERN_FIELDS.map(field => [field, track[field]]))]));
  });
  return { tempo: state.tempo, locked: state.locked, kit: state.kit, style, swing: state.swing, humanize: state.humanize, seed: state.seed, snap: state.snap, grid, selectionResolution: resolution, midiOutput: state.midiOutput, exportBars: state.exportBars, master, effects: Object.fromEntries(Object.keys(DEFAULT_EFFECTS).map(name => [name, effects[name]])), midiBindings, fills, autoFill, tracks, pattern, patterns };
}

// Mixer identity: Save calls this so every saved track gets a UUID once; the legacy id stays for MIDI-learn and hat choke.
export function ensureTrackUuids(state, make = () => globalThis.crypto.randomUUID()) {
  for (const track of state.tracks) if (!track.uuid) track.uuid = make();
}

export function projectJSON(state) {
  return JSON.stringify({ format: 'bloom-rhythm', version: 11, state });
}
