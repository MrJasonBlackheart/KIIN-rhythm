export const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const QUALITIES = { major: [0, 4, 7], minor: [0, 3, 7], suspended: [0, 5, 7], diminished: [0, 3, 6] };
export const MODIFIERS = { sixth: 9, seventh: 10, maj7: 11, ninth: 14 };
export const PRESETS = [
  ['Felt piano', 'triangle', .004, 2.1, .7, .55, 5200, .3, 5, 'felt', 'Soft hammers · warm strings'],
  ['Glass piano', 'sine', .002, 1.7, .5, .85, 10000, .4, 7, 'glass', 'Crystalline struck partials'],
  ['Electric keys', 'triangle', .003, 1.4, .75, .6, 7200, .5, 8, 'electric', 'Dynamic FM tines · mellow bark'],
  ['Grand illusion', 'triangle', .002, 3, .8, .8, 10000, .3, 4, 'grand', 'Bright strings · resonant body'],
  ['Cloud atlas', 'sawtooth', .8, 1.5, .9, 2.5, 4800, .5, 24, 'cloud', 'Wide ensemble · slow spectral drift'],
  ['Velvet pad', 'triangle', .12, .7, .8, .5, 2600, .5, 10, 'velvet', 'Hollow pulse · close and focused'],
  ['Dew pluck', 'sawtooth', .002, 1.1, .7, .32, 8000, .4, 8, 'pluck', 'Physical string · woody decay'],
  ['Silk strings', 'sawtooth', .24, .8, .85, .9, 6500, .4, 16, 'strings', 'Bowed ensemble · delayed vibrato'],
  ['Amber brass', 'sawtooth', .055, .4, .8, .24, 5800, .8, 5, 'brass', 'Breath attack · opening formants'],
  ['Round bass', 'sine', .006, .4, .85, .18, 1800, .3, 0, 'round', 'Pure low end · rounded transient'],
  ['Rubber bass', 'square', .004, .3, .65, .15, 3200, 1.5, 4, 'rubber', 'Elastic FM · percussive growl'],
  ['Analog bass', 'sawtooth', .004, .35, .75, .2, 3400, 1.7, 6, 'analog', 'Saw + pulse · resonant filter snap'],
  ['Prism lead', 'sawtooth', .012, .4, .85, .3, 8000, .7, 10, 'prism', 'Sync-spectrum lead · singing edge'],
  ['Soft organ', 'sine', .006, .15, 1, .12, 11000, .2, 7, 'organ', 'Drawbars · key click · percussion'],
  ['Orbit bell', 'sine', .002, 2.5, .4, 1.5, 11000, .3, 12, 'bell', 'Inharmonic FM · long metallic bloom'],
  ['Pulse arcade', 'square', .003, .25, .7, .12, 9500, .3, 2, 'arcade', 'Narrow pulse · clean chiptune bite'],
].map(([name, wave, attack, decay, sustain, release, cutoff, resonance, width, voice, character]) =>
  ({ name, wave, attack, decay, sustain, release, cutoff, resonance, width, voice, character }));
const LEGACY_FACTORY = [
  [.006, 1.4, .12, .5, 3200, .3, 4], [.003, 1.8, .08, .7, 6200, .5, 2],
  [.004, .8, .28, .4, 2600, 1, 7], [.003, 2.2, .15, .65, 5600, .4, 1],
  [1.1, 1.5, .8, 2.5, 2400, .8, 18], [.18, .5, .65, .7, 1700, .6, 9],
  [.003, .28, .03, .2, 3800, 1.2, 6], [.35, .7, .7, 1.1, 3300, .5, 12],
  [.07, .35, .65, .25, 2100, 1.8, 5], [.006, .3, .7, .15, 700, .3, 0],
  [.009, .18, .35, .12, 850, 3, 3], [.008, .22, .55, .18, 1100, 2, 5],
  [.02, .25, .6, .3, 4200, 1.5, 8], [.015, .1, .9, .15, 6000, .2, 3],
  [.002, 2.5, .01, 1.3, 7500, .4, 8], [.005, .25, .4, .15, 3000, 1, 2],
];
export function refreshFactorySounds(project) {
  const keys = ['attack', 'decay', 'sustain', 'release', 'cutoff', 'resonance', 'width'];
  for (const t of project.tracks) {
    if (!t.synth.voice && t.synth.wave === PRESETS[t.preset].wave &&
        keys.every((key, i) => t.synth[key] === LEGACY_FACTORY[t.preset][i])) {
      t.synth = { ...PRESETS[t.preset] };
    }
  }
  return project;
}
let counter = 0;
export const trackUuid = () => (globalThis.crypto?.randomUUID?.() ?? `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, '0').slice(-12)}`);
export const uid = () => `${Date.now().toString(36)}-${counter++}`;
export const wrap = (value, length) => ((value % length) + length) % length;
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export function chord(root, quality = 'major', modifiers = [], voicing = 0, bass = -1, key = null) {
  let intervals = QUALITIES[quality] || QUALITIES.major;
  if (key) {
    const scale = key.mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const degree = scale.indexOf(wrap(root - key.root, 12));
    if (degree < 0) return [];
    intervals = [0, 2, 4].map(offset => {
      const i = degree + offset;
      return scale[i % 7] + 12 * Math.floor(i / 7) - scale[degree];
    });
  }
  const notes = [...new Set([...intervals, ...modifiers.map(m => MODIFIERS[m]).filter(Number.isFinite)])]
    .map(n => 60 + root + n).sort((a, b) => a - b);
  for (let i = 0; i < Math.abs(voicing); i++) {
    if (voicing > 0) notes.push(notes.shift() + 12);
    else notes.unshift(notes.pop() - 12);
  }
  if (bass !== null) notes.unshift(48 + root + bass * 12);
  return [...new Set(notes)].filter(n => n >= 0 && n <= 127).sort((a, b) => a - b);
}
export function performanceStep(notes, mode, step, slop = 0, random = Math.random) {
  if (!notes.length) return [];
  let selected = notes, spacing = 0, duration = .43;
  if (mode === 'arp') selected = [notes[step % notes.length]];
  if (mode === 'harp') { selected = step % 8 === 0 ? notes : []; spacing = .13; duration = .9; }
  if (mode === 'strum') { selected = step % 4 === 0 ? (step % 8 ? [...notes].reverse() : notes) : []; spacing = .045; duration = 1.6; }
  if (mode === 'rhythm') selected = [0, 3, 6].includes(step % 8) ? notes : [];
  return selected.map((pitch, i) => ({
    pitch, offset: i * spacing + random() * slop * .12, duration,
    velocity: Math.round(88 - slop * 15 + random() * slop * 25),
  }));
}
export function createTrack(index = 0) {
  return { id: uid(), name: `Track ${String(index + 1).padStart(2, '0')}`, channel: index + 1, route: 'internal',
    uuid: trackUuid(), preset: 0, synth: { ...PRESETS[0] }, bars: 4, mute: false, volume: .65, notes: [],
    role: 'chord', register: 0, pattern: createPattern() };
}
export function addTrack(project) {
  if (project.tracks.length >= 16) throw new RangeError('The maximum is 16 tracks.');
  const track = createTrack(project.tracks.length);
  project.tracks.push(track);
  return track;
}
export function removeTrack(project, id) {
  if (project.tracks.length <= 1) throw new RangeError('Keep at least one track.');
  project.tracks = project.tracks.filter(t => t.id !== id);
}
export const DEFAULT_CONTROLS = {
  quality: 'major', colors: [], voicing: 0, bass: '-1', keyMode: false, keyRoot: 0, keyScale: 'major',
  performance: 'chord', slop: 0, loop: true, overdub: true, countIn: true, grid: .25,
};
export const DEFAULT_EFFECTS = { reverbAmount: 0, reverbTone: 6500, delayAmount: 0, delayTime: .32, delayFeedback: .35, reverbType: 'room', reverbDecay: 2 };
// Effects are edited in KIIN / Mix. reverbType, reverbDecay and reverbPreset are optional so version 1 projects keep loading.
export function validateEffects(value) {
  const ranges = { reverbAmount: [0, 1], reverbTone: [500, 12000], delayAmount: [0, 1], delayTime: [.06, 1], delayFeedback: [0, .7] };
  if (!value || Object.entries(ranges).some(([key, [min, max]]) =>
    !Number.isFinite(value[key]) || value[key] < min || value[key] > max)) throw new Error('Invalid reverb or delay settings.');
  if ((value.reverbType !== undefined && !['hall', 'room', 'plate'].includes(value.reverbType))
    || (value.reverbDecay !== undefined && !(Number.isFinite(value.reverbDecay) && value.reverbDecay >= .1 && value.reverbDecay <= 5))
    || (value.reverbPreset !== undefined && !(typeof value.reverbPreset === 'string' && value.reverbPreset.length <= 40))) throw new Error('Invalid reverb or delay settings.');
  return value;
}
export function createProject() {
  return { version: 1, name: 'Untitled session', tempo: 108, tracks: [createTrack()],
    controls: { ...DEFAULT_CONTROLS, colors: [] }, effects: { ...DEFAULT_EFFECTS },
    bank: createChordBank(), progression: createProgression(),
    guide: { enabled: false, bars: 4, initial: { root: 0, notes: [60, 64, 67] }, events: [] } };
}
export function createPattern() {
  return { enabled: false, division: .25, gate: .65, swing: 0,
    steps: Array.from({ length: 16 }, (_, i) => i % 4 ? 0 : i % 8 ? 76 : 110) };
}
export function createChordBank() {
  return [[0, 'C', [60, 64, 67]], [2, 'Dm', [62, 65, 69]], [4, 'Em', [64, 67, 71]],
    [5, 'F', [60, 65, 69]], [7, 'G', [62, 67, 71]], [9, 'Am', [60, 64, 69]], [11, 'Bdim', [62, 65, 71]]]
    .map(([root, name, notes]) => ({ root, name, notes }));
}
export function createProgression(enabled = true, beats = 4) {
  const length = beats * 7, bars = Math.ceil(length / 4);
  return { enabled, bars, ...(length !== bars * 4 || bars > 16 ? { legacyLength: length } : {}),
    clips: Array.from({ length: 7 }, (_, bank) => ({ id: uid(), bank, start: bank * beats, duration: beats })) };
}
export const progressionLength = p => p.legacyLength ?? p.bars * 4;
export function validateProgression(p) {
  const fail = () => { throw new Error('Invalid Harmony timeline. Use non-overlapping clips on the 1/16 grid inside its bar length.'); };
  if (!p || typeof p.enabled !== 'boolean') fail();
  if (p.beats !== undefined) {
    if (![1, 2, 4, 8, 16].includes(p.beats) || p.clips !== undefined || p.bars !== undefined) fail();
    return p;
  }
  if (!Number.isInteger(p.bars) || p.bars < 1 || (p.bars > 16 && !(p.bars === 28 && p.legacyLength === 112)) ||
      (p.legacyLength !== undefined && !((p.legacyLength === 7 && p.bars === 2) ||
        (p.legacyLength === 14 && p.bars === 4) || (p.legacyLength === 112 && p.bars === 28))) ||
      !Array.isArray(p.clips) || p.clips.length > 256) fail();
  let end = 0; const ids = new Set();
  for (const c of [...p.clips].sort((a, b) => (a?.start ?? 0) - (b?.start ?? 0))) {
    if (!c || typeof c.id !== 'string' || ids.has(c.id) || !Number.isInteger(c.bank) || c.bank < 0 || c.bank > 6 ||
        !Number.isFinite(c.start) || !Number.isFinite(c.duration) || c.start < end - 1e-8 || c.duration < .25 ||
        Math.abs(c.start * 4 - Math.round(c.start * 4)) > 1e-8 ||
        Math.abs(c.duration * 4 - Math.round(c.duration * 4)) > 1e-8 ||
        c.start + c.duration > progressionLength(p) + 1e-8) fail();
    ids.add(c.id); end = c.start + c.duration;
  }
  return p;
}
export function editProgression(p, id, kind, value) {
  const next = structuredClone(p), clips = next.clips.sort((a, b) => a.start - b.start), c = clips.find(c => c.id === id);
  if (!c) throw new Error('Select a chord clip first.');
  if (kind === 'left') { c.duration += c.start - value; c.start = value; }
  else if (kind === 'right') c.duration = value - c.start;
  else if (kind === 'move' || kind === 'order') {
    if (kind === 'move' && (value < 0 || value + c.duration > progressionLength(p))) throw new Error('Keep the chord inside the Harmony length.');
    const collision = clips.some(other => other !== c && value < other.start + other.duration && value + c.duration > other.start);
    if (collision || kind === 'order') {
      const gaps = clips.map((clip, i) => clip.start - (i ? clips[i - 1].start + clips[i - 1].duration : 0));
      const center = value + c.duration / 2;
      const target = kind === 'order' ? clamp(value, 0, clips.length - 1) : clips.reduce((best, clip, i) => Math.abs(clip.start + clip.duration / 2 - center) <
        Math.abs(clips[best].start + clips[best].duration / 2 - center) ? i : best, 0);
      clips.splice(clips.indexOf(c), 1); clips.splice(target, 0, c);
      let end = 0; clips.forEach((clip, i) => { clip.start = end + gaps[i]; end = clip.start + clip.duration; });
    } else c.start = value;
  } else throw new Error('Choose a move or a left/right edge edit.');
  next.clips.sort((a, b) => a.start - b.start);
  validateProgression(next); return next;
}
export function upgradeMusic(project) {
  project.bank ??= createChordBank();
  project.guide ??= { enabled: false, bars: 4, initial: { root: 0, notes: [60, 64, 67] }, events: [] };
  project.progression ??= createProgression(!project.guide.enabled && !project.tracks.some(t => t.notes.length || t.pattern?.enabled));
  if (project.progression.beats !== undefined) project.progression = createProgression(project.progression.enabled, project.progression.beats);
  project.progression.clips.sort((a, b) => a.start - b.start);
  for (const t of project.tracks) { t.role ??= 'chord'; t.register ??= 0; t.pattern ??= createPattern(); t.uuid ??= trackUuid(); }
  return project;
}
export function validateChord(value) {
  if (!value || !Number.isInteger(value.root) || value.root < 0 || value.root > 11 ||
      !Array.isArray(value.notes) || value.notes.length < 1 || value.notes.length > 16 ||
      new Set(value.notes).size !== value.notes.length ||
      value.notes.some(n => !Number.isInteger(n) || n < 0 || n > 127))
    throw new Error('Use 1–16 distinct MIDI notes (0–127) and a valid chord root.');
  return value;
}
export function followerPitch(guide, degree, role = 'melody', register = 0) {
  const intervals = [...new Set([0, ...guide.notes.map(n => wrap(n - guide.root, 12))])].sort((a, b) => a - b);
  let base = (role === 'bass' ? 36 : 60) + guide.root + register * 12;
  const highest = base + intervals[6 % intervals.length] + 12 * Math.floor(6 / intervals.length);
  base -= Math.max(0, Math.ceil((highest - 127) / 12)) * 12;
  return base +
    intervals[wrap(degree, intervals.length)] + 12 * Math.floor(degree / intervals.length);
}
export function guideAt(guide, beat) {
  const phase = wrap(Math.max(0, beat) + 1e-8, guide.bars * 4);
  let chord = guide.initial;
  for (const event of guide.events) { if (event.beat > phase + 1e-8) break; chord = event; }
  return chord;
}
export function bankStepAt(project, beat) {
  return bankClipAt(project, beat)?.bank ?? -1;
}
export function bankClipAt(project, beat) {
  const phase = wrap(Math.max(0, beat) + 1e-8, progressionLength(project.progression));
  return project.progression.clips.find(c => c.start <= phase && c.start + c.duration > phase) ?? null;
}
export function harmonyBoundary(project, beat) {
  if (!project.guide.enabled) {
    const p = project.progression, length = progressionLength(p), cycle = Math.floor((Math.max(0, beat) + 1e-8) / length);
    return p.clips.flatMap(c => [c.start, c.start + c.duration]).sort((a, b) => a - b)
      .map(b => cycle * length + b).find(b => b > beat + 1e-8) ?? (cycle + 1) * length;
  }
  const length = project.guide.bars * 4, cycle = Math.floor((Math.max(0, beat) + 1e-8) / length);
  return project.guide.events.map(e => cycle * length + e.beat).find(b => b > beat + 1e-8) ?? (cycle + 1) * length;
}
export function patternHits(pattern, from, to) {
  const hits = [];
  for (let step = Math.max(0, Math.floor(from / pattern.division) - 1); step * pattern.division < to; step++) {
    const beat = (step + (step % 2 ? pattern.swing : 0)) * pattern.division;
    const velocity = pattern.steps[step % 16];
    if (velocity && beat >= from && beat < to) hits.push({ beat, step, velocity, duration: pattern.division * pattern.gate });
  }
  return hits;
}
export function patternPitches(track, guide, step, degree) {
  if (!guide.notes.length) return [];
  return track.role === 'chord' ? [...guide.notes] :
    [followerPitch(guide, degree ?? (track.role === 'bass' ? 0 : step % 7), track.role, track.register)];
}
export function chordsFromMidi(tracks) {
  const events = [];
  for (const track of tracks) if (track.channel !== 10) for (const note of track.notes) {
    events.push({ beat: note.start, pitch: note.pitch, on: 1 }, { beat: note.start + note.duration, pitch: note.pitch, on: -1 });
  }
  events.sort((a, b) => a.beat - b.beat || a.on - b.on);
  const counts = new Map(), signatures = new Set(), chords = [];
  for (let i = 0; i < events.length;) {
    const beat = events[i].beat; let onset = false;
    while (i < events.length && events[i].beat <= beat + 1e-8) {
      const e = events[i++], count = (counts.get(e.pitch) || 0) + e.on;
      if (count > 0) counts.set(e.pitch, count); else counts.delete(e.pitch);
      onset ||= e.on > 0;
    }
    if (!onset || counts.size < 2) continue;
    const notes = [...counts.keys()].sort((a, b) => a - b), signature = notes.join(',');
    if (signatures.has(signature)) continue;
    if (notes.length > 16) throw new Error(`The chord at beat ${beat + 1} exceeds 16 notes. Reduce layers before making a bank.`);
    signatures.add(signature);
    chords.push({ name: `Chord ${chords.length + 1}`, root: notes[0] % 12, notes });
    if (chords.length === 8) break;
  }
  return { chords: chords.slice(0, 7), more: chords.length > 7 };
}
export function putNote(track, note, grid = .25) {
  const length = track.bars * 4;
  const result = {
    id: note.id || uid(), pitch: clamp(Math.round(note.pitch), 0, 127),
    start: clamp(Math.round(note.start / grid) * grid, 0, length - grid),
    duration: 0, velocity: clamp(Math.round(note.velocity ?? 90), 1, 127),
  };
  result.duration = clamp(Math.round(note.duration / grid) * grid, grid, length - result.start);
  const index = track.notes.findIndex(n => n.id === result.id);
  if (index < 0) track.notes.push(result); else track.notes[index] = result;
  return result;
}
export function deleteNote(track, id) { track.notes = track.notes.filter(n => n.id !== id); }
export function recordNote(track, pitch, start, end, recordStart, velocity = 90, grid = .25, id) {
  const length = track.bars * 4;
  const a = Math.max(start, recordStart), b = Math.min(end, recordStart + length);
  if (b <= a || a >= recordStart + length) return null;
  return putNote(track, { id, pitch, start: a - recordStart, duration: b - a, velocity }, grid);
}
export function loopOccurrences(note, length, from, to) {
  const hits = [];
  for (let cycle = Math.max(0, Math.floor((from - note.start) / length)); cycle * length + note.start < to; cycle++) {
    const beat = cycle * length + note.start;
    if (beat >= from) hits.push(beat);
  }
  return hits;
}
export function validateProject(value) {
  const fail = () => { throw new Error('Invalid project. Import a Bloom project exported by this app.'); };
  if (!value || value.version !== 1 || typeof value.name !== 'string' || value.name.length > 200 ||
      !Number.isFinite(value.tempo) || value.tempo < 40 || value.tempo > 240 ||
      !Array.isArray(value.tracks) || value.tracks.length < 1 || value.tracks.length > 16) fail();
  if (value.effects !== undefined) validateEffects(value.effects);
  if (value.progression !== undefined) validateProgression(value.progression);
  if (value.bank !== undefined) {
    if (!Array.isArray(value.bank) || value.bank.length !== 7) fail();
    for (const c of value.bank) {
      validateChord(c);
      if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 40) fail();
    }
  }
  if (value.guide !== undefined) {
    const g = value.guide;
    if (!g || typeof g.enabled !== 'boolean' || !Number.isInteger(g.bars) || g.bars < 1 || g.bars > 16 ||
        !Array.isArray(g.events) || g.events.length > 4096) fail();
    validateChord(g.initial);
    let previous = -1;
    for (const event of g.events) {
      validateChord(event);
      if (typeof event.id !== 'string' || !Number.isFinite(event.beat) || event.beat < 0 ||
          event.beat >= g.bars * 4 || event.beat <= previous) fail();
      previous = event.beat;
    }
  }
  if (value.controls !== undefined) {
    const c = value.controls;
    if (!c || !['major', 'minor', 'suspended', 'diminished'].includes(c.quality) ||
        !Array.isArray(c.colors) || c.colors.length > 4 || !c.colors.every(k => Object.keys(MODIFIERS).includes(k)) ||
        !Number.isInteger(c.voicing) || c.voicing < -4 || c.voicing > 4 || !['-2', '-1', '0', 'off'].includes(c.bass) ||
        !Number.isInteger(c.keyRoot) || c.keyRoot < 0 || c.keyRoot > 11 || !['major', 'minor'].includes(c.keyScale) ||
        !['chord', 'arp', 'strum', 'rhythm', 'harp'].includes(c.performance) ||
        !Number.isFinite(c.slop) || c.slop < 0 || c.slop > 100 || ![.25, .5, 1].includes(c.grid) ||
        ['keyMode', 'loop', 'overdub', 'countIn'].some(k => typeof c[k] !== 'boolean')) fail();
  }
  const ids = new Set(), uuids = new Set();
  for (const t of value.tracks) {
    if (!t || typeof t.id !== 'string' || ids.has(t.id) || typeof t.name !== 'string' || t.name.length > 80 ||
        !Number.isInteger(t.channel) || t.channel < 1 || t.channel > 16 ||
        !['internal', 'external', 'both'].includes(t.route) || !Number.isInteger(t.bars) || t.bars < 1 || t.bars > 16 ||
        !Number.isInteger(t.preset) || !PRESETS[t.preset] || typeof t.mute !== 'boolean' ||
        !Number.isFinite(t.volume) || t.volume < 0 || t.volume > 1 || !Array.isArray(t.notes) || t.notes.length > 10000) fail();
    ids.add(t.id);
    // Optional mixer-strip fields (absent in older projects: centre pan, sends at full, as before).
    if (t.uuid !== undefined && (typeof t.uuid !== 'string' || !/^[0-9a-f-]{8,64}$/i.test(t.uuid) || uuids.has(t.uuid))) fail();
    if (t.uuid) uuids.add(t.uuid);
    if (t.pan !== undefined && (!Number.isFinite(t.pan) || t.pan < -1 || t.pan > 1)) fail();
    for (const k of ['reverbSend', 'delaySend']) if (t[k] !== undefined && (!Number.isFinite(t[k]) || t[k] < 0 || t[k] > 1)) fail();
    if (t.role !== undefined && !['chord', 'melody', 'bass'].includes(t.role)) fail();
    if (t.register !== undefined && (!Number.isInteger(t.register) || t.register < -1 || t.register > 1)) fail();
    if (t.pattern !== undefined) {
      const p = t.pattern;
      if (!p || typeof p.enabled !== 'boolean' || ![.25, .5, 1].includes(p.division) ||
          !Number.isFinite(p.gate) || p.gate < .05 || p.gate > 1 || !Number.isFinite(p.swing) || p.swing < 0 || p.swing > .6 ||
          !Array.isArray(p.steps) || p.steps.length !== 16 || p.steps.some(v => !Number.isInteger(v) || v < 0 || v > 127)) fail();
    }
    const ranges = { attack: [.002, 3], decay: [.05, 3], sustain: [0, 1], release: [.05, 4], cutoff: [100, 12000], resonance: [.1, 8], width: [0, 30] };
    if (!t.synth || !['sine', 'triangle', 'square', 'sawtooth'].includes(t.synth.wave)) fail();
    for (const [k, [lo, hi]] of Object.entries(ranges))
      if (!Number.isFinite(t.synth[k]) || t.synth[k] < lo || t.synth[k] > hi) fail();
    const noteIds = new Set();
    for (const n of t.notes) {
      if (!n || typeof n.id !== 'string' || noteIds.has(n.id) || !Number.isInteger(n.pitch) || n.pitch < 0 || n.pitch > 127 ||
          !Number.isFinite(n.start) || n.start < 0 || n.start >= t.bars * 4 ||
          !Number.isFinite(n.duration) || n.duration <= 0 || n.start + n.duration > t.bars * 4 + 1e-8 ||
          !Number.isInteger(n.velocity) || n.velocity < 1 || n.velocity > 127) fail();
      noteIds.add(n.id);
    }
  }
  return value;
}
export function midiBytes(channel, pitch, velocity, on = true) {
  return [(on ? 0x90 : 0x80) + clamp(channel - 1, 0, 15), pitch, on ? velocity : 0];
}
