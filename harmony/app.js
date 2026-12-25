import { ROOTS, PRESETS, uid, wrap, clamp, chord, performanceStep, createProject, addTrack, removeTrack,
  putNote, deleteNote, recordNote, loopOccurrences, validateProject, refreshFactorySounds, DEFAULT_CONTROLS, DEFAULT_EFFECTS,
  upgradeMusic, validateChord, followerPitch, guideAt, bankStepAt, bankClipAt, progressionLength, validateProgression,
  editProgression, harmonyBoundary, patternHits, patternPitches, chordsFromMidi, createTrack } from './core.js?v=980d7b2';
import { SoundEngine } from './audio.js?v=980d7b2';
import { suiteHost } from './mixer.js?v=980d7b2';
import { createMixSheet, applyControl } from '../shared/mixer-ui/mix-ui.js?v=980d7b2';
import { createAppLink } from '../shared/mixer-ui/link.js?v=980d7b2';
import { parseMidi, exportMidi } from './midi-file.js?v=980d7b2';

const $ = id => document.getElementById(id);
const STORAGE = 'bloom-project-v1';
const status = message => { $('status').textContent = message; };
let effectsState = { ...DEFAULT_EFFECTS };
const mixSheet = createMixSheet('harmony');
let project = createProject();
try {
  const saved = localStorage.getItem(STORAGE);
  if (saved) project = refreshFactorySounds(validateProject(JSON.parse(saved)));
} catch (error) { status(`Saved project could not be loaded: ${error.message} Your stored data was left intact.`); }
upgradeMusic(project);
let selected = project.tracks[0].id, armed = selected;
let quality = 'major', colors = new Set(), voicing = 0, selectedNote = null, erase = false;
let playing = false, origin = 0, cursor = 0, recording = null, grid = .25;
let transportRequest = 0;
let rootGesture = 0;
let lastRollPaint = 0;
const held = new Map(), temporaryQuality = new Map(), temporaryColors = new Map();
const engine = new SoundEngine(status);
const autoVoices = new Map(), autoCursors = new Map();
const bankCursors = new Map();
let selectedClip = null, timelineDrag = null;
const timelineUndo = [];
const copyChord = c => ({ root: c.root, notes: [...c.notes] });
let liveGuide = copyChord(project.guide.initial), activeGuide = copyChord(liveGuide), lastGuideKind = 'root', editingBank = 0;
const track = () => project.tracks.find(t => t.id === selected);
const beatSeconds = () => 60 / project.tempo;
const beatAt = time => (time - origin) / beatSeconds();
const timeAt = beat => origin + beat * beatSeconds();
const currentBeat = () => playing ? beatAt(engine.now) : 0;
const keyConfig = () => $('key-mode').checked ? { root: +$('key-root').value, mode: $('key-scale').value } : null;
const effectiveQuality = () => [...temporaryQuality.values()].at(-1) || quality;
const effectiveColors = () => [...new Set([...colors, ...temporaryColors.values()])];
const pitches = root => chord(root, effectiveQuality(), effectiveColors(), voicing,
  $('bass').value === 'off' ? null : +$('bass').value, keyConfig());
const pitchName = pitch => `${ROOTS[wrap(pitch, 12)]}${Math.floor(pitch / 12) - 1}`;

function save() {
  project.effects = readEffects();
  project.controls = { quality, colors: [...colors], voicing, grid, bass: $('bass').value,
    keyMode: $('key-mode').checked, keyRoot: +$('key-root').value, keyScale: $('key-scale').value,
    performance: $('performance').value, slop: +$('slop').value,
    loop: $('loop').checked, overdub: $('overdub').checked, countIn: $('count-in').checked };
  try { localStorage.setItem(STORAGE, JSON.stringify(project)); $('save-state').textContent = 'Saved on this browser'; return true; }
  catch (error) { $('save-state').textContent = 'Not saved'; status(`Browser save failed: ${error.message}. Use Save to keep a project file.`); return false; }
}
function restoreControls() {
  timelineUndo.length = 0; selectedClip = null;
  const c = project.controls || DEFAULT_CONTROLS;
  quality = c.quality; colors = new Set(c.colors); voicing = c.voicing; grid = c.grid;
  for (const [id, key] of [['bass', 'bass'], ['key-root', 'keyRoot'], ['key-scale', 'keyScale'],
    ['performance', 'performance'], ['slop', 'slop']]) $(id).value = c[key];
  $('grid').value = [...$('grid').options].find(o => +o.value === grid).value;
  for (const [id, key] of [['key-mode', 'keyMode'], ['loop', 'loop'], ['overdub', 'overdub'], ['count-in', 'countIn']])
    $(id).checked = c[key];
  $('slop-value').textContent = `${c.slop}%`;
  effectsState = { ...DEFAULT_EFFECTS, ...project.effects };
  showEffects();
  liveGuide = copyChord(project.guide.initial); activeGuide = copyChord(liveGuide); lastGuideKind = 'bank';
}
// Effect settings live in the project; KIIN / Mix (the sheet or a Mix tab) edits them.
function readEffects() { return { ...effectsState }; }
function updateEffects() { engine.setEffects(effectsState); }
function showEffects() { mixSheet.mix.setValues(effectsState); updateEffects(); }
function button(text, fn, className = '') {
  const b = document.createElement('button'); b.textContent = text; b.className = className; b.onclick = fn; return b;
}
function option(value, text) {
  const o = document.createElement('option'); o.value = value; o.textContent = text; return o;
}
function renderTracks() {
  $('tracks').replaceChildren();
  for (const t of project.tracks) {
    const row = document.createElement('div');
    row.className = `track${t.id === selected ? ' selected' : ''}`;
    row.tabIndex = 0; row.setAttribute('role', 'group'); row.setAttribute('aria-label', t.name);
    row.onclick = () => selectTrack(t.id);
    row.onkeydown = e => { if (e.target === row && ['Enter', ' '].includes(e.key)) { e.preventDefault(); selectTrack(t.id); } };
    const name = document.createElement('div'); name.className = 'track-name';
    const dot = document.createElement('span'); dot.className = 'track-color'; name.append(dot, document.createTextNode(t.name));
    const small = document.createElement('small'); small.textContent = `${PRESETS[t.preset].name} · ${t.bars} bars`;
    const actions = document.createElement('div'); actions.className = 'track-actions';
    actions.append(
      button(armed === t.id ? '● ARMED' : 'ARM', e => {
        e.stopPropagation();
        if (recording) { status('Finish or stop recording before changing the armed track.'); return; }
        armed = t.id; selectTrack(t.id);
      }, armed === t.id ? 'armed' : ''),
      button(t.mute ? 'UNMUTE' : 'MUTE', e => {
        e.stopPropagation(); quiet(t); t.mute = !t.mute; save(); renderTracks();
      }, t.mute ? 'active' : ''),
      button('×', e => {
        e.stopPropagation();
        if (project.tracks.length === 1) { status('Keep at least one track.'); return; }
        if (recording?.trackId === t.id) finishRecording();
        quiet(t); removeTrack(project, t.id); engine.removeTrack(t);
        if (armed === t.id) armed = project.tracks[0].id;
        if (selected === t.id) selected = project.tracks[0].id;
        save(); renderAll();
      })
    );
    actions.lastChild.setAttribute('aria-label', `Delete ${t.name}`);
    const routing = document.createElement('div'); routing.className = 'track-channel';
    const label = document.createElement('label'); label.textContent = 'CH';
    const channel = document.createElement('select'); channel.setAttribute('aria-label', `${t.name} MIDI channel`);
    for (let i = 1; i <= 16; i++) channel.append(option(i, i));
    channel.value = t.channel;
    channel.onchange = () => { quiet(t); t.channel = +channel.value; save(); };
    const route = document.createElement('select'); route.className = 'route'; route.setAttribute('aria-label', `${t.name} sound routing`);
    for (const [v, text] of [['internal', 'Internal'], ['external', 'MIDI'], ['both', 'Both']]) route.append(option(v, text));
    route.value = t.route;
    route.onchange = () => {
      quiet(t); t.route = route.value; save(); if (t.id === selected) renderSound();
      if (t.route !== 'internal' && !engine.output) status('No MIDI output selected. Connect a MIDI device; choose Both to retain internal sound.');
    };
    routing.onclick = e => e.stopPropagation();
    routing.append(label, channel, route); row.append(name, small, actions, routing); $('tracks').append(row);
  }
  $('track-count').textContent = `${String(project.tracks.length).padStart(2, '0')} / 16`;
  $('add-track').disabled = project.tracks.length >= 16;
}
function selectTrack(id) {
  if (selected !== id) { releaseHeld(); selected = id; selectedNote = null; }
  renderAll();
}
function renderAll() {
  renderTracks(); renderSound(); renderRoll(); renderMusic();
  $('project-name').value = project.name; $('tempo').value = project.tempo;
  $('bars').value = track().bars;
  $('bars').disabled = !!recording;
}
const timelineScale = () => +$('progression-zoom').value;
const timelineClip = () => project.progression.clips.find(c => c.id === selectedClip);
function selectClip(id) {
  selectedClip = id;
  document.querySelectorAll('[data-clip]').forEach(el => el.classList.toggle('selected', el.dataset.clip === id));
  const c = timelineClip();
  for (const id of ['clip-apply', 'clip-earlier', 'clip-later', 'clip-delete']) $(id).disabled = !c;
  $('clip-start').value = c?.start ?? 0; $('clip-duration').value = c?.duration ?? 4;
  if (c) $('clip-bank').value = c.bank;
}
function paintTimeline(p) {
  for (const c of p.clips) {
    const el = [...$('harmony-timeline').querySelectorAll('[data-clip]')].find(el => el.dataset.clip === c.id);
    if (!el) continue;
    el.style.left = `${c.start * timelineScale()}px`; el.style.width = `${c.duration * timelineScale()}px`;
    el.querySelector('.clip-body').firstChild.textContent = project.bank[c.bank].name;
    el.querySelector('small').textContent = `${c.start} + ${c.duration} beats`;
  }
}
function renderTimeline() {
  if (timelineDrag) return;
  const p = project.progression, lane = $('harmony-timeline');
  $('progression-bars').querySelector('[data-legacy]')?.remove();
  if (p.bars > 16) {
    const legacy = option(p.bars, `${p.bars} bars (legacy)`); legacy.dataset.legacy = ''; $('progression-bars').append(legacy);
  }
  $('progression-bars').value = p.bars; $('progression-undo').disabled = !timelineUndo.length;
  $('progression-whole').hidden = !p.legacyLength || p.bars > 16;
  lane.replaceChildren(); lane.style.width = `${p.bars * 4 * timelineScale()}px`;
  lane.style.backgroundImage = `repeating-linear-gradient(to right,transparent 0,transparent ${timelineScale() - 1}px,var(--grid-line) ${timelineScale() - 1}px,var(--grid-line) ${timelineScale()}px)`;
  for (let b = 0; b < p.bars; b++) {
    const bar = document.createElement('span'); bar.className = 'harmony-bar'; bar.textContent = String(b + 1).padStart(2, '0');
    bar.style.left = `${b * 4 * timelineScale()}px`; bar.style.width = `${4 * timelineScale()}px`; lane.append(bar);
  }
  $('clip-bank').replaceChildren(...project.bank.map((c, i) => option(i, c.name)));
  for (const c of p.clips) {
    const el = document.createElement('div'); el.className = 'harmony-clip'; el.dataset.clip = c.id;
    for (const kind of ['left', 'move', 'right']) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.edit = kind;
      b.className = kind === 'move' ? 'clip-body' : 'clip-edge';
      b.setAttribute('aria-label', `${kind === 'move' ? 'Move' : `Resize ${kind} edge of`} ${project.bank[c.bank].name}`);
      if (kind === 'move') { b.append(document.createElement('span'), document.createElement('small')); b.onclick = () => selectClip(c.id); }
      else b.textContent = kind === 'left' ? '‹' : '›';
      b.onpointerdown = e => beginTimelineDrag(e, c.id, kind);
      b.onkeydown = e => {
        if (e.ctrlKey || e.metaKey || e.isComposing || (e.altKey && kind !== 'move')) return;
        if (!['ArrowLeft', 'ArrowRight', 'Delete', 'Backspace'].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation(); selectClip(c.id);
        if (['Delete', 'Backspace'].includes(e.key)) { $('clip-delete').click(); return; }
        const delta = e.key === 'ArrowLeft' ? -1 : 1, grid = +$('progression-grid').value;
        try {
          const current = timelineClip(), order = project.progression.clips.indexOf(current);
          commitTimeline(editProgression(project.progression, c.id, e.altKey && kind === 'move' ? 'order' : kind,
            e.altKey && kind === 'move' ? order + delta : (kind === 'right' ? current.start + current.duration : current.start) + delta * grid));
          [...lane.querySelectorAll('[data-clip]')].find(el => el.dataset.clip === c.id)?.querySelector(`[data-edit="${kind}"]`).focus();
        } catch (error) { $('timeline-message').textContent = error.message; }
      };
      el.append(b);
    }
    lane.append(el);
  }
  const playhead = document.createElement('div'); playhead.id = 'harmony-playhead'; playhead.className = 'playhead'; playhead.hidden = true; lane.append(playhead);
  if (!timelineClip()) selectedClip = p.clips[0]?.id ?? null;
  paintTimeline(p); selectClip(selectedClip); renderBankPlayback();
  if (p.legacyLength) $('timeline-message').textContent = `Legacy loop preserved at ${p.legacyLength} beats.${p.bars > 16 ? ' Shorten/remove excess clips before selecting 1–16 bars.' : ' Use full bars to extend its end without changing chords.'}`;
}
function commitTimeline(next, message = 'Harmony timeline saved.') {
  const selection = selectedClip; cancelTimelineDrag(); selectedClip = selection;
  validateProgression(next);
  if (JSON.stringify(next) === JSON.stringify(project.progression)) return;
  timelineUndo.push(structuredClone(project.progression)); if (timelineUndo.length > 30) timelineUndo.shift();
  project.progression = next; cancelAuto(); harmonyChanged(); save(); renderMusic(); renderBankPlayback();
  $('timeline-message').textContent = message;
}
function cancelTimelineDrag() {
  if (!timelineDrag) return;
  const d = timelineDrag; timelineDrag = null; cancelAnimationFrame(d.frame);
  if (d.target.hasPointerCapture(d.pointer)) d.target.releasePointerCapture(d.pointer);
  renderTimeline(); $('timeline-message').textContent = 'Drag canceled. No changes.';
}
function beginTimelineDrag(e, id, kind) {
  if (e.button !== 0 || timelineDrag) return;
  e.preventDefault(); selectClip(id); e.currentTarget.focus({ preventScroll: true });
  const target = e.currentTarget, original = structuredClone(project.progression), c = original.clips.find(c => c.id === id);
  const d = timelineDrag = { id, kind, target, original, clip: c, pointer: e.pointerId, x: e.clientX,
    current: e.clientX, scroll: $('harmony-scroll').scrollLeft, preview: original, valid: true, moved: false };
  target.setPointerCapture(e.pointerId);
  const update = (schedule = true) => {
    if (timelineDrag !== d) return;
    const rect = $('harmony-scroll').getBoundingClientRect();
    if (Math.abs(d.current - d.x) > 4) d.moved = true;
    if (d.moved && d.current < rect.left + 20) $('harmony-scroll').scrollLeft -= 8;
    if (d.moved && d.current > rect.right - 20) $('harmony-scroll').scrollLeft += 8;
    const dx = d.current - d.x + $('harmony-scroll').scrollLeft - d.scroll;
    if (Math.abs(dx) > 4) d.moved = true;
    if (d.moved) {
      const grid = +$('progression-grid').value, delta = Math.round(dx / timelineScale() / grid) * grid;
      try {
        d.preview = editProgression(d.original, id, kind, (kind === 'right' ? c.start + c.duration : c.start) + delta);
        d.valid = true; paintTimeline(d.preview); $('timeline-message').textContent = 'Release to apply. Escape cancels.';
      } catch (error) { d.valid = false; $('timeline-message').textContent = `Not applied: ${error.message}`; }
      target.parentElement.classList.toggle('invalid', !d.valid);
    }
    if (schedule) d.frame = requestAnimationFrame(() => update());
  };
  const finish = event => {
    if (timelineDrag !== d || event.pointerId !== d.pointer) return;
    if (event.type !== 'pointerup') { cancelTimelineDrag(); return; }
    d.current = event.clientX; update(false);
    timelineDrag = null; cancelAnimationFrame(d.frame);
    if (target.hasPointerCapture(d.pointer)) target.releasePointerCapture(d.pointer);
    if (d.moved && d.valid) commitTimeline(d.preview);
    else { renderTimeline(); if (d.moved) $('timeline-message').textContent = 'No change. Keep clips inside the length without overlapping neighbors.'; }
  };
  target.onpointermove = event => { if (event.pointerId === d.pointer) { d.current = event.clientX; update(false); } };
  target.onpointerup = finish; target.onpointercancel = finish; target.onlostpointercapture = finish;
  d.frame = requestAnimationFrame(() => update());
}
for (let bars = 1; bars <= 16; bars++) $('progression-bars').append(option(bars, `${bars} bar${bars === 1 ? '' : 's'}`));
$('progression-bars').onchange = () => {
  const next = structuredClone(project.progression); next.bars = +$('progression-bars').value; delete next.legacyLength;
  try { commitTimeline(next); } catch {
    $('progression-bars').value = project.progression.bars;
    $('timeline-message').textContent = `Shorten, move or delete clips beyond bar ${next.bars} before reducing the length. Nothing was cut.`;
  }
};
$('progression-whole').onclick = () => { const next = structuredClone(project.progression); delete next.legacyLength; commitTimeline(next); };
for (const id of ['progression-grid', 'progression-zoom']) $(id).onchange = () => { cancelTimelineDrag(); renderTimeline(); };
$('progression-undo').onclick = () => {
  cancelTimelineDrag(); const previous = timelineUndo.pop(); if (!previous) return;
  previous.enabled = project.progression.enabled; project.progression = previous;
  cancelAuto(); harmonyChanged(); save(); renderMusic(); $('timeline-message').textContent = 'Harmony edit undone.';
};
for (const id of ['harmony-timeline', 'chord-editor']) $(id).addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('progression-undo').click(); }
});
$('clip-apply').onclick = () => {
  try {
    const next = structuredClone(project.progression), c = next.clips.find(c => c.id === selectedClip);
    if (!c) throw new Error('Select a chord clip first.');
    c.start = +$('clip-start').value; c.duration = +$('clip-duration').value; c.bank = +$('clip-bank').value;
    next.clips.sort((a, b) => a.start - b.start); commitTimeline(next);
  } catch (error) { $('timeline-message').textContent = error.message; }
};
$('clip-add').onclick = () => {
  try {
    const next = structuredClone(project.progression); let start = 0;
    for (const c of next.clips) { if (c.start - start >= .25) break; start = c.start + c.duration; }
    const following = next.clips.find(c => c.start >= start);
    const duration = Math.min(4, (following?.start ?? progressionLength(next)) - start);
    if (duration < .25) throw new Error('Make room by shortening or deleting a chord first.');
    const clip = { id: uid(), bank: +$('clip-bank').value, start, duration };
    next.clips.push(clip); next.clips.sort((a, b) => a.start - b.start); selectedClip = clip.id; commitTimeline(next);
  } catch (error) { $('timeline-message').textContent = error.message; }
};
$('clip-delete').onclick = () => { const next = structuredClone(project.progression); next.clips = next.clips.filter(c => c.id !== selectedClip); commitTimeline(next); };
for (const [id, delta] of [['clip-earlier', -1], ['clip-later', 1]]) $(id).onclick = () => {
  if (timelineClip()) commitTimeline(editProgression(project.progression, selectedClip, 'order', project.progression.clips.indexOf(timelineClip()) + delta));
};
function guideHold() { return [...held.values()].filter(h => h.kind !== 'follower' && h.notes.length).at(-1); }
function guideForBeat(beat) {
  const h = guideHold();
  return h ? { root: h.root, notes: h.notes } :
    playing && project.guide.enabled ? guideAt(project.guide, beat) :
    playing && project.progression.enabled ?
      (bankPassActive(beat) ? project.bank[bankStepAt(project, beat)] : null) || { root: 0, notes: [] } : liveGuide;
}
const followerNotes = (c, degree, t) => c.notes.length ? [followerPitch(c, degree, t.role, t.register)] : [];
const bankDriving = () => project.progression.enabled && !project.guide.enabled;
const bankPassActive = beat => $('loop').checked || beat < progressionLength(project.progression) - 1e-8;
const automaticFollower = h => h.kind === 'follower' && playing && !guideHold() &&
  (project.guide.enabled || project.progression.enabled);
function renderBankPlayback() {
  const index = playing && currentBeat() >= 0 && bankPassActive(currentBeat()) && bankDriving() && !guideHold() ? bankStepAt(project, currentBeat()) : -1;
  document.querySelectorAll('[data-bank]').forEach((b, i) => {
    b.classList.toggle('playing', i === index);
    if (i === index) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  const clip = index >= 0 ? bankClipAt(project, currentBeat())?.id : null;
  document.querySelectorAll('[data-clip]').forEach(el => {
    el.classList.toggle('playing', el.dataset.clip === clip);
    if (el.dataset.clip === clip) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
  });
  const line = $('harmony-playhead');
  if (line) { line.hidden = !playing || !bankDriving() || !bankPassActive(currentBeat()); line.style.left = `${wrap(Math.max(0, currentBeat()), progressionLength(project.progression)) * timelineScale()}px`; }
}
function sameChord(a, b) { return a.root === b.root && a.notes.join(',') === b.notes.join(','); }
function cancelAuto(trackId) {
  if (trackId) bankCursors.delete(trackId); else bankCursors.clear();
  for (const [id, voice] of autoVoices) if (!trackId || voice.track.id === trackId) {
    captureVoice(voice, Math.min(engine.now, voice.end)); engine.release(id); autoVoices.delete(id);
  }
  for (const t of project.tracks) if (!trackId || t.id === trackId)
    autoCursors.set(t.id, playing ? Math.max(0, beatAt(engine.now + .008)) : 0);
  engine.tick();
}
function recordGuide(c) {
  if (!recording?.prepared || !project.guide.enabled) return;
  const g = project.guide, relative = currentBeat() - recording.start;
  if (relative < 0) { g.initial = copyChord(c); return; }
  if (currentBeat() >= recording.end) return;
  if (g.events.length >= 4096) { finishRecording(); status('Harmony guide is full. Start a new take or clear the guide.'); return; }
  const beat = Math.round(relative * 960) / 960;
  if (beat >= g.bars * 4) return;
  g.events = g.events.filter(e => Math.abs(e.beat - beat) > 1 / 1920);
  g.events.push({ id: uid(), beat, ...copyChord(c) }); g.events.sort((a, b) => a.beat - b.beat);
}
function refreshGuide(liveChange = false, retune = true) {
  const h = guideHold(), next = guideForBeat(Math.max(0, currentBeat()));
  if (h) { liveGuide = copyChord(next); lastGuideKind = h.kind; }
  if (sameChord(activeGuide, next)) return;
  activeGuide = copyChord(next);
  if (liveChange) {
    cancelAuto(); recordGuide(activeGuide);
    if (!playing && !project.guide.events.length) { project.guide.initial = copyChord(activeGuide); save(); }
  }
  if (retune) for (const hold of held.values()) if (hold.kind === 'follower') {
    if (automaticFollower(hold) && !liveChange) {
      hold.notes = followerNotes(activeGuide, hold.degree, trackByHold(hold));
      continue;
    }
    releaseVoices(hold); hold.notes = followerNotes(activeGuide, hold.degree, trackByHold(hold));
    hold.next = engine.now + .015; hold.origin = hold.next; hold.step = 0;
    if (hold.ready && holdMode(hold) === 'chord') startSustain(hold);
  }
  renderFollowers();
}
const trackByHold = h => project.tracks.find(t => t.id === h.trackId);
const holdMode = h => trackByHold(h)?.pattern.enabled ? 'pattern' : h.kind === 'follower' ? 'chord' : $('performance').value;
function renderFollowers() {
  const t = track();
  document.querySelectorAll('[data-degree]').forEach((b, degree) => {
    b.disabled = t.role === 'chord';
    const pitch = followerPitch(activeGuide, degree, t.role === 'bass' ? 'bass' : 'melody', t.register);
    b.textContent = activeGuide.notes.length ? pitchName(pitch) : 'Rest';
    b.setAttribute('aria-label', `Follower ${degree + 1}: ${activeGuide.notes.length ? pitchName(pitch) : 'rest'}`);
    b.classList.toggle('active', [...held.values()].some(h => h.kind === 'follower' && h.degree === degree));
  });
}
function renderMusic() {
  const t = track(), p = t.pattern;
  $('track-role').value = t.role; $('follower-register').value = t.register; $('follower-register').disabled = t.role === 'chord';
  $('guide-enabled').checked = project.guide.enabled; $('guide-bars').value = project.guide.bars;
  $('progression-enabled').checked = project.progression.enabled;
  renderTimeline();
  $('progression-source').hidden = !project.guide.enabled;
  $('guide-count').textContent = `${project.guide.events.length} changes`;
  document.querySelectorAll('[data-bank]').forEach((b, i) => { b.textContent = project.bank[i].name; });
  $('pattern-enabled').checked = p.enabled; $('pattern-division').value = p.division;
  $('pattern-gate').value = p.gate; $('pattern-swing').value = p.swing;
  $('pattern-gate-value').textContent = `${Math.round(p.gate * 100)}%`;
  $('pattern-swing-value').textContent = `${Math.round(p.swing * 100)}%`;
  document.querySelectorAll('[data-step]').forEach((b, i) => {
    const v = p.steps[i]; b.textContent = v ? v >= 100 ? '◆' : '●' : '–';
    b.classList.toggle('active', v > 0); b.classList.toggle('accented', v >= 100);
    b.setAttribute('aria-label', `Step ${i + 1}: ${v ? `velocity ${v}` : 'rest'}. Cycle rest, note, accent.`);
    b.setAttribute('aria-pressed', v > 0);
  });
  renderFollowers();
}
function renderSound() {
  $('preset').value = track().preset;
  $('synth-controls').replaceChildren();
  const specs = [
    ['attack', 'ATTACK', .002, 3, .001, v => `${(+v).toFixed(2)} s`],
    ['decay', 'DECAY', .05, 3, .01, v => `${(+v).toFixed(2)} s`],
    ['sustain', 'SUSTAIN', 0, 1, .01, v => `${Math.round(v * 100)}%`],
    ['release', 'RELEASE', .05, 4, .01, v => `${(+v).toFixed(2)} s`],
    ['cutoff', 'BRIGHTNESS', 100, 12000, 10, v => `${(v / 1000).toFixed(1)} kHz`],
    ['resonance', 'RESONANCE', .1, 8, .1, v => `${(+v).toFixed(1)}`],
    ['width', 'WIDTH', 0, 30, 1, v => `${v} ct`],
  ];
  for (const [key, name, min, max, step, format] of specs) {
    const label = document.createElement('label'); label.textContent = name;
    const output = document.createElement('output'); output.textContent = format(track().synth[key]);
    const input = document.createElement('input'); input.type = 'range'; input.min = min; input.max = max; input.step = step;
    input.value = track().synth[key]; input.setAttribute('aria-label', name);
    input.oninput = () => { track().synth[key] = +input.value; output.textContent = format(input.value); save(); };
    label.append(output, input); $('synth-controls').append(label);
  }
  // Mixer strip: pan and the shared-effect sends, stored on the track (optional fields; defaults centre / full).
  const external = track().route === 'external';
  const strip = [
    ['pan', 'PAN', -1, 1, .01, 0, v => (+v === 0 ? 'C' : `${Math.round(Math.abs(v) * 100)}${v < 0 ? 'L' : 'R'}`)],
    ['reverbSend', 'REVERB SEND', 0, 1, .01, 1, v => `${Math.round(v * 100)}%`],
    ['delaySend', 'DELAY SEND', 0, 1, .01, 1, v => `${Math.round(v * 100)}%`],
  ];
  const note = document.createElement('p'); note.className = 'strip-note';
  note.textContent = external ? 'MIDI only' : '';
  note.hidden = !external; $('synth-controls').append(note);
  for (const [key, name, min, max, step, neutral, format] of strip) {
    const label = document.createElement('label'); label.textContent = name;
    const value = track()[key] ?? neutral;
    const output = document.createElement('output'); output.textContent = format(value);
    const input = document.createElement('input'); input.type = 'range'; input.min = min; input.max = max; input.step = step;
    input.value = value; input.disabled = external; input.dataset.strip = key; input.setAttribute('aria-label', name);
    input.oninput = () => { track()[key] = +input.value; output.textContent = format(input.value); engine.setTrackMix(track()); save(); };
    input.ondblclick = () => { input.value = neutral; input.oninput(); };
    label.append(output, input); $('synth-controls').append(label);
  }
}
function updateHarmony() {
  document.querySelectorAll('#qualities button').forEach(b => {
    const active = b.dataset.quality === effectiveQuality(); b.classList.toggle('active', active); b.setAttribute('aria-pressed', active);
  });
  document.querySelectorAll('#modifiers button').forEach(b => {
    const active = effectiveColors().includes(b.dataset.color); b.classList.toggle('active', active); b.setAttribute('aria-pressed', active);
  });
  document.querySelectorAll('.root').forEach((b, root) => {
    const outside = !pitches(root).length;
    b.classList.toggle('outside', outside); b.setAttribute('aria-disabled', outside);
    b.classList.toggle('held', [...held.values()].some(h => h.root === root));
  });
  $('voice-value').textContent = voicing > 0 ? `+${voicing}` : voicing;
  document.querySelectorAll('[data-bank]').forEach((b, i) => {
    const active = [...held.values()].some(h => h.kind === 'bank' && h.bank === i);
    b.classList.toggle('active', active); b.setAttribute('aria-pressed', active);
  });
}
function harmonyChanged() {
  for (const h of held.values()) {
    releaseVoices(h);
    if (h.kind === 'root') h.notes = pitches(h.root);
    if (h.kind === 'bank') h.notes = [...project.bank[h.bank].notes];
    h.step = 0; h.next = engine.now + .015; h.origin = h.next;
  }
  if (!guideHold() && !playing && lastGuideKind === 'root') {
    const notes = pitches(liveGuide.root); if (notes.length) liveGuide = { root: liveGuide.root, notes };
  }
  refreshGuide(true, false);
  for (const h of held.values()) {
    if (h.kind === 'follower') h.notes = followerNotes(activeGuide, h.degree, trackByHold(h));
    if (h.ready && h.playable && holdMode(h) === 'chord') startSustain(h);
  }
  updateHarmony();
}
function momentary(b, value, map, latch) {
  let down;
  b.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault(); b.focus({ preventScroll: true }); b.setPointerCapture(e.pointerId);
    down = { at: performance.now(), played: held.size > 0, generation: rootGesture, id: e.pointerId };
    map.set(e.pointerId, value); harmonyChanged();
  };
  const up = e => {
    if (!down || down.id !== e.pointerId) return;
    const tap = !down.played && down.generation === rootGesture && performance.now() - down.at < 280 && !held.size && e.type !== 'pointercancel';
    map.delete(e.pointerId); if (tap) latch(); down = null; harmonyChanged();
  };
  b.onpointerup = up; b.onpointercancel = up; b.onlostpointercapture = up;
  b.onkeydown = e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) { latch(); harmonyChanged(); }
    }
  };
}
async function enableAudio() {
  await engine.start();
}
function captureVoice(v, until) {
  if (!recording || !recording.prepared || recording.trackId !== v.track.id) return;
  const id = v.take === recording.id ? v.recordId : undefined;
  const n = recordNote(v.track, v.pitch, beatAt(v.start), beatAt(until), recording.start, v.velocity, v.quantization, id);
  if (n) {
    v.take = recording.id; v.recordId = n.id;
    recording.added.add(n.id); recording.dirty = true;
  }
}
function liveNote(h, pitch, at, duration = Infinity, velocity = 90) {
  const t = project.tracks.find(t => t.id === h.trackId);
  if (!t || t.mute) return;
  const id = engine.note(t, pitch, at, duration, velocity);
  h.voices.push({ id, pitch, start: at, end: at + duration, track: t, velocity,
    quantization: t.pattern.enabled || +$('slop').value > 0 ? 1 / 960 : grid });
}
function startSustain(h) {
  if (automaticFollower(h)) return;
  h.notes.forEach(p => liveNote(h, p, engine.now + .015 + Math.random() * +$('slop').value / 100 * .06));
}
function releaseVoices(h) {
  for (const v of h.voices) {
    engine.release(v.id); captureVoice(v, Math.min(engine.now, v.end));
  }
  h.voices = [];
  engine.tick();
}
function releaseHeld() {
  for (const h of held.values()) releaseVoices(h);
  held.clear(); updateHarmony(); renderFollowers();
}
async function holdRoot(id, root) {
  return holdChord(id, root, pitches(root), 'root');
}
async function holdChord(id, root, notes, kind, bank) {
  if (held.has(id) || !notes.length) return;
  rootGesture++;
  const h = { root, kind, bank, trackId: selected, notes, voices: [], step: 0, next: 0, ready: false, playable: track().role === 'chord' };
  held.set(id, h); refreshGuide(true); updateHarmony();
  if (h.playable && ![...held.values()].some(other => other !== h && other.playable)) cancelAuto(selected);
  try {
    await enableAudio();
    if (held.get(id) !== h) return;
    h.ready = true;
    h.next = engine.now + .015; h.origin = h.next;
    if (h.playable && holdMode(h) === 'chord') startSustain(h);
    scheduler();
  } catch (error) { if (held.get(id) === h) held.delete(id); refreshGuide(true); updateHarmony(); status(error.message); }
}
async function holdFollower(id, degree) {
  if (held.has(id) || track().role === 'chord') return;
  const h = { kind: 'follower', degree, trackId: selected, notes: followerNotes(activeGuide, degree, track()),
    voices: [], step: 0, next: 0, ready: false, playable: true };
  held.set(id, h); renderFollowers();
  if (![...held.values()].some(other => other !== h && other.playable)) cancelAuto(selected);
  try {
    await enableAudio();
    if (held.get(id) !== h) return;
    h.ready = true; h.next = engine.now + .015; h.origin = h.next;
    if (holdMode(h) === 'chord') startSustain(h);
    scheduler();
  } catch (error) { if (held.get(id) === h) held.delete(id); renderFollowers(); status(error.message); }
}
function releaseRoot(id) {
  const h = held.get(id);
  if (h) { releaseVoices(h); held.delete(id); if (h.kind !== 'follower') refreshGuide(true); updateHarmony(); renderFollowers(); if (recording?.dirty) renderRoll(); }
}
function dropStrips() { for (const t of project.tracks) engine.removeTrack(t); }
function quiet(t = track()) {
  cancelAuto(t.id);
  for (const [id, h] of held) if (h.trackId === t.id) {
    releaseVoices(h); held.delete(id);
  }
  engine.silenceTrack(t.id); refreshGuide(true); updateHarmony(); renderFollowers();
}
async function startTransport(countIn = false) {
  const request = ++transportRequest;
  await enableAudio();
  if (request !== transportRequest || document.hidden) return false;
  if (playing) return true;
  origin = (suiteHost()?.takeStart() ?? engine.now + .12) + (countIn ? 4 * beatSeconds() : 0);
  cursor = countIn ? -4 : 0; playing = true;
  autoCursors.clear(); bankCursors.clear(); refreshGuide();
  for (const h of held.values()) if (h.kind === 'follower' && automaticFollower(h)) {
    releaseVoices(h); h.next = timeAt(0); h.origin = h.next;
  }
  $('tempo').disabled = true; $('play').textContent = 'Ⅱ'; $('play').setAttribute('aria-label', 'Pause');
  if (project.tracks.every(t => t.mute)) status('All tracks are muted. Unmute a track to hear it.');
  else if (!bankDriving() && !project.tracks.some(t => !t.mute && (t.notes.length || t.pattern.enabled)))
    status('No loop notes yet. Hold a root to play, record a loop, or enable Track pattern.');
  return true;
}
function finishRecording() {
  if (!recording) return;
  const r = recording, t = project.tracks.find(t => t.id === r.trackId);
  if (r.prepared && t) {
    const end = Math.min(engine.now, timeAt(r.end));
    for (const h of held.values()) for (const v of h.voices)
      if (v.track.id === t.id) captureVoice(v, Math.min(end, v.end));
    for (const v of autoVoices.values()) if (v.track.id === t.id) captureVoice(v, Math.min(end, v.end));
  }
  recording = null; $('record').classList.remove('recording'); $('record').setAttribute('aria-pressed', 'false');
  $('bars').disabled = false; save(); renderRoll();
  $('guide-enabled').disabled = false; $('guide-bars').disabled = false; renderMusic();
  status(r.prepared ? 'Take saved in this browser. Playback continues until you stop.' : 'Recording canceled before its start boundary.');
}
function stopTransport() {
  cancelTimelineDrag();
  transportRequest++;
  finishRecording(); releaseHeld(); autoVoices.clear(); autoCursors.clear(); bankCursors.clear(); engine.panic(); playing = false; cursor = 0;
  activeGuide = copyChord(liveGuide); renderFollowers();
  $('tempo').disabled = false; $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Play');
  $('position').innerHTML = '01<span> . </span>1'; $('record-state').textContent = 'Ready to explore';
  renderBankPlayback();
}
function prepareRecording() {
  if (!recording || recording.prepared) return;
  const t = project.tracks.find(t => t.id === recording.trackId);
  if (!t) return;
  if (!recording.overdub) t.notes = [];
  if (project.guide.enabled) {
    const initial = copyChord(guideForBeat(recording.start));
    if (!project.guide.events.length || !recording.overdub) { project.guide.events = []; project.guide.bars = t.bars; }
    project.guide.initial = initial; renderMusic();
  }
  recording.prepared = true;
  renderRoll();
}
async function toggleRecording() {
  if (recording) { finishRecording(); return; }
  const wasPlaying = playing, t = project.tracks.find(t => t.id === armed);
  if (t.mute) { status('Unmute the armed track before recording.'); return; }
  if (project.guide.enabled && project.guide.events.length && project.guide.bars !== t.bars) {
    status('Match the harmony loop length to the armed track before recording, or turn Guide loop off.'); return;
  }
  if (selected !== armed) selectTrack(armed);
  if (!await startTransport(!wasPlaying && $('count-in').checked)) return;
  const length = t.bars * 4;
  const start = wasPlaying ? Math.ceil((Math.max(0, currentBeat()) + .2) / length) * length : 0;
  recording = { id: uid(), trackId: t.id, start, end: start + length, prepared: false, overdub: $('overdub').checked, added: new Set(), dirty: false };
  $('record').classList.add('recording'); $('record').setAttribute('aria-pressed', 'true'); $('bars').disabled = true;
  $('guide-enabled').disabled = true; $('guide-bars').disabled = true;
  status(wasPlaying ? 'Recording queued for the next track-loop boundary.' : 'Recording one full loop; generated notes are captured individually.');
}
function scheduler() {
  if (!engine.context || engine.context.state !== 'running') return;
  const now = engine.now, horizon = now + .11, seconds = beatSeconds();
  refreshGuide();
  for (const [id, v] of autoVoices) {
    captureVoice(v, Math.min(now, v.end));
    if (v.end <= now) autoVoices.delete(id);
  }
  if (playing) {
    const from = cursor, to = beatAt(horizon);
    if (recording && to >= recording.start) prepareRecording();
    const captureUntil = recording && to >= recording.end ? timeAt(recording.end) : now;
    for (const h of held.values()) for (const v of h.voices) captureVoice(v, Math.min(captureUntil, v.end));
    if (to > from) {
      const max = bankDriving() ? Math.max(progressionLength(project.progression), ...project.tracks.filter(t => t.notes.length).map(t => t.bars * 4)) :
        Math.max(...project.tracks.map(t => t.bars * 4));
      for (const t of project.tracks) {
        if (t.mute) continue;
        for (const n of t.notes) {
          for (const at of loopOccurrences(n, t.bars * 4, Math.max(0, from), Math.max(0, to))) {
            if (!$('loop').checked && at >= t.bars * 4) continue;
            if (recording?.trackId === t.id && recording.added.has(n.id) && at < recording.end) continue;
            engine.note(t, n.pitch, timeAt(at), n.duration * seconds, n.velocity);
          }
        }
        const generating = t.pattern.enabled && (!t.notes.length || recording?.trackId === t.id);
        const manual = [...held.values()].some(h => h.trackId === t.id && h.playable);
        const autoFrom = Math.max(0, autoCursors.get(t.id) ?? from);
        const autoTo = recording?.trackId === t.id ? Math.min(to, recording.end) : to;
        const bankGenerating = bankDriving() && t.role === 'chord' && !t.pattern.enabled &&
          (!t.notes.length || recording?.trackId === t.id);
        if (bankGenerating && !manual) {
          let beat = bankCursors.get(t.id) ?? Math.max(0, from, recording?.trackId === t.id ? recording.start : 0);
          while (beat < autoTo) {
            if (!$('loop').checked && beat >= progressionLength(project.progression)) break;
            const end = Math.min(harmonyBoundary(project, beat), recording?.trackId === t.id ? recording.end : Infinity);
            for (const pitch of guideForBeat(beat).notes) {
              const at = timeAt(beat), until = timeAt(end), id = engine.note(t, pitch, at, until - at, 90);
              autoVoices.set(id, { id, track: t, pitch, start: at, end: until, velocity: 90, quantization: 1 / 960 });
            }
            beat = end;
          }
          bankCursors.set(t.id, beat);
        }
        if (generating && !manual) for (const hit of patternHits(t.pattern, autoFrom, Math.max(autoFrom, autoTo))) {
          if (!$('loop').checked && hit.beat >= (bankDriving() ? progressionLength(project.progression) : t.bars * 4)) continue;
          if (recording?.trackId === t.id && hit.beat < recording.start) continue;
          for (const pitch of patternPitches(t, guideForBeat(hit.beat), hit.step)) {
            const at = timeAt(hit.beat), end = at + hit.duration * seconds;
            const id = engine.note(t, pitch, at, hit.duration * seconds, hit.velocity);
            autoVoices.set(id, { id, track: t, pitch, start: at, end, velocity: hit.velocity, quantization: 1 / 960 });
          }
        }
        autoCursors.set(t.id, Math.max(autoFrom, to));
      }
      if ($('count-in').checked && from < 0) {
        for (let b = Math.ceil(from); b < Math.min(0, to); b++) {
          const clickTrack = { ...project.tracks[0], route: 'internal', mute: false, volume: .25,
            synth: { ...PRESETS[13], attack: .002, decay: .05, sustain: 0, release: .05 } };
          engine.note(clickTrack, b % 4 === 0 ? 88 : 81, timeAt(b), .045, 90);
        }
      }
      cursor = to;
      if (!$('loop').checked && currentBeat() >= max && !recording) { stopTransport(); return; }
    }
    if (recording && currentBeat() >= recording.end) finishRecording();
  }
  for (const h of held.values()) {
    h.voices = h.voices.filter(v => {
      if (v.end > now) return true;
      captureVoice(v, v.end);
      return false;
    });
    if (!h.ready || !h.playable || !h.next) continue;
    if (automaticFollower(h) && holdMode(h) === 'chord') {
      while (h.next < horizon) {
        const beat = Math.max(0, beatAt(h.next)), end = timeAt(harmonyBoundary(project, beat));
        const t = trackByHold(h);
        for (const pitch of followerNotes(guideForBeat(beat), h.degree, t))
          liveNote(h, pitch, Math.max(h.next, timeAt(0)), end - Math.max(h.next, timeAt(0)));
        h.next = end;
      }
      continue;
    }
    if (holdMode(h) === 'chord') continue;
    if (h.next < now - .1) h.next = now + .015;
    while (h.next < horizon) {
      const t = trackByHold(h);
      if (holdMode(h) === 'pattern') {
        const velocity = t.pattern.steps[h.step % 16];
        const notes = h.kind === 'follower' && playing ?
          followerNotes(guideForBeat(Math.max(0, beatAt(h.next))), h.degree, t) : h.notes;
        if (velocity) for (const pitch of notes) liveNote(h, pitch, h.next, t.pattern.division * t.pattern.gate * seconds, velocity);
        h.step++;
        const base = h.origin + h.step * t.pattern.division * seconds;
        h.next = base + (h.step % 2 ? t.pattern.swing * t.pattern.division * seconds : 0);
        if (h.next < now - .1) { h.origin = now + .015; h.step = 0; h.next = h.origin; }
      } else {
        for (const e of performanceStep(h.notes, $('performance').value, h.step, +$('slop').value / 100))
          liveNote(h, e.pitch, h.next + e.offset * seconds, e.duration * seconds, e.velocity);
        h.step++; h.next += .5 * seconds;
      }
    }
  }
  engine.tick();
}
function animation() {
  if (playing) {
    renderBankPlayback();
    const beat = currentBeat();
    $('position').innerHTML = beat < 0 ? `<span>IN </span>${Math.ceil(-beat)}` :
      `${String(Math.floor(beat / 4) + 1).padStart(2, '0')}<span> . </span>${Math.floor(wrap(beat, 4)) + 1}`;
    const line = $('playhead');
    if (line) line.style.left = `${48 + wrap(Math.max(0, beat), track().bars * 4) * pixelsPerBeat()}px`;
    $('record-state').textContent = recording ? (beat < recording.start ? `Record in ${Math.ceil(recording.start - beat)} beats` :
      `● Recording · ${Math.max(0, Math.ceil(recording.end - beat))} beats left`) : 'Loop playing';
    if (recording?.dirty && performance.now() - lastRollPaint > 150) {
      recording.dirty = false; lastRollPaint = performance.now(); renderRoll();
    }
  }
  requestAnimationFrame(animation);
}
const ROW = 17, TOP = 25, HIGH = 127, LOW = 0;
function pixelsPerBeat() { return Math.max(24, Math.min(50, ($('roll-scroll').clientWidth - 48) / 16)); }
function renderRoll() {
  const t = track(), ppb = pixelsPerBeat(), width = 48 + t.bars * 4 * ppb;
  const roll = $('roll'); roll.replaceChildren(); roll.style.width = `${width}px`;
  roll.style.height = `${TOP + (HIGH - LOW + 1) * ROW}px`;
  const ruler = document.createElement('div'); ruler.className = 'roll-ruler'; ruler.style.width = `${width - 48}px`;
  for (let b = 0; b < t.bars; b++) {
    const el = document.createElement('span'); el.textContent = String(b + 1).padStart(2, '0'); el.style.width = `${4 * ppb}px`; ruler.append(el);
  }
  roll.append(ruler);
  for (let p = HIGH; p >= LOW; p--) {
    const row = document.createElement('div'); row.className = `pitch-row${[1, 3, 6, 8, 10].includes(p % 12) ? ' dark' : ''}`;
    row.style.top = `${TOP + (HIGH - p) * ROW}px`;
    row.style.backgroundImage = `repeating-linear-gradient(to right,transparent 0,transparent ${ppb * grid - 1}px,var(--grid-line) ${ppb * grid - 1}px,var(--grid-line) ${ppb * grid}px)`;
    row.style.backgroundPositionX = '48px';
    const label = document.createElement('span'); label.className = 'pitch-label'; label.textContent = pitchName(p);
    row.append(label); roll.append(row);
  }
  for (const n of t.notes) {
    if (n.pitch < LOW || n.pitch > HIGH) continue;
    const el = document.createElement('div'); el.className = `note${n.id === selectedNote ? ' selected' : ''}`;
    el.dataset.id = n.id; el.style.left = `${48 + n.start * ppb}px`;
    el.style.top = `${TOP + (HIGH - n.pitch) * ROW + 1}px`; el.style.width = `${Math.max(5, n.duration * ppb - 1)}px`;
    el.textContent = pitchName(n.pitch); el.tabIndex = 0; el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${pitchName(n.pitch)}, beat ${n.start + 1}, ${n.duration} beats`);
    el.onpointerdown = e => beginNoteDrag(e, n, el);
    el.ondblclick = e => { e.preventDefault(); deleteSelected(n.id); };
    el.onkeydown = e => { if (e.key === 'Enter') { selectedNote = n.id; renderRoll(); } };
    roll.append(el);
  }
  const line = document.createElement('div'); line.id = 'playhead'; line.className = 'playhead'; line.style.left = '48px'; roll.append(line);
  roll.setAttribute('aria-label', `Editable MIDI piano roll for ${t.name}`);
  $('note-count').textContent = `${t.notes.length} NOTES`;
  const note = t.notes.find(n => n.id === selectedNote);
  $('note-editor').hidden = !note;
  if (note) {
    $('note-pitch').value = note.pitch; $('note-start').value = note.start;
    $('note-length').value = note.duration; $('note-velocity').value = note.velocity;
  }
}
function deleteSelected(id = selectedNote) {
  if (!id) return;
  if (!canEditNotes()) return;
  quiet(); deleteNote(track(), id); selectedNote = null; save(); renderRoll();
}
function canEditNotes() {
  if (recording?.trackId !== selected) return true;
  status('Finish this take before editing its notes. Other tracks remain editable.');
  return false;
}
function beginNoteDrag(e, note, el) {
  if (e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  if (!canEditNotes()) return;
  if (erase) { deleteSelected(note.id); return; }
  selectedNote = note.id;
  document.querySelectorAll('.note.selected').forEach(n => n.classList.remove('selected'));
  el.classList.add('selected');
  const resize = e.clientX > el.getBoundingClientRect().right - 9;
  const start = { ...note }, x = e.clientX, y = e.clientY, ppb = pixelsPerBeat();
  el.setPointerCapture(e.pointerId);
  let moved = false;
  el.onpointermove = move => {
    if (move.pointerId !== e.pointerId) return;
    const dx = Math.round((move.clientX - x) / ppb / grid) * grid;
    const dy = Math.round((y - move.clientY) / ROW);
    if (!dx && !dy && !moved) return;
    moved = true;
    const updated = resize ? { ...start, duration: start.duration + dx } :
      { ...start, start: clamp(start.start + dx, 0, track().bars * 4 - start.duration), pitch: clamp(start.pitch + dy, LOW, HIGH) };
    const result = putNote(track(), updated, grid);
    el.style.left = `${48 + result.start * ppb}px`; el.style.top = `${TOP + (HIGH - result.pitch) * ROW + 1}px`;
    el.style.width = `${Math.max(5, result.duration * ppb - 1)}px`; el.textContent = pitchName(result.pitch);
  };
  const end = () => {
    el.onpointermove = null; el.onpointerup = null; el.onpointercancel = null;
    if (moved) quiet();
    save(); renderRoll();
  };
  el.onpointerup = end; el.onpointercancel = end;
}
$('roll').onpointerdown = e => {
  if (e.button !== 0 || e.target.closest('.note') || e.target.closest('.pitch-label')) return;
  if (!canEditNotes()) return;
  const rect = $('roll').getBoundingClientRect(), x = e.clientX - rect.left - 48, y = e.clientY - rect.top - TOP;
  if (x < 0 || y < 0) return;
  if (erase) return;
  const pitch = HIGH - Math.floor(y / ROW);
  if (pitch < LOW || pitch > HIGH) return;
  const start = Math.floor(x / pixelsPerBeat() / grid) * grid;
  if (start >= track().bars * 4) return;
  selectedNote = putNote(track(), { pitch, start, duration: grid, velocity: 90 }, grid).id;
  save(); renderRoll();
};

for (const [q, text] of [['major', 'Major'], ['minor', 'Minor'], ['suspended', 'Sus'], ['diminished', 'Dim']]) {
  const b = button(text, null); b.dataset.quality = q;
  momentary(b, q, temporaryQuality, () => { quality = q; save(); }); $('qualities').append(b);
}
for (const [c, text] of [['sixth', '6'], ['seventh', '♭7'], ['maj7', 'maj7'], ['ninth', '9']]) {
  const b = button(text, null); b.dataset.color = c;
  momentary(b, c, temporaryColors, () => { if (colors.has(c)) colors.delete(c); else colors.add(c); save(); });
  $('modifiers').append(b);
}
const keys = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j'];
ROOTS.forEach((root, index) => {
  $('key-root').append(option(index, root));
  $('bank-root').append(option(index, root));
  const b = document.createElement('button'); b.className = `root${root.includes('#') ? ' black' : ''}`;
  b.setAttribute('aria-label', `Play ${root} chord`); b.dataset.root = index;
  b.append(document.createTextNode(root));
  b.onpointerdown = e => { if (e.button !== 0) return; e.preventDefault(); b.focus({ preventScroll: true }); b.setPointerCapture(e.pointerId); holdRoot(`p${e.pointerId}`, index); };
  const release = e => releaseRoot(`p${e.pointerId}`);
  b.onpointerup = release; b.onpointercancel = release; b.onlostpointercapture = release;
  b.onkeydown = e => {
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing) {
      e.preventDefault(); if (!e.repeat) holdRoot(`enter${index}`, index);
    }
  };
  b.onkeyup = e => { if (e.key === 'Enter') releaseRoot(`enter${index}`); };
  b.onblur = () => releaseRoot(`enter${index}`);
  $('keyboard').append(b);
});
function wireMusicPad(b, name, press) {
  b.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault(); b.focus({ preventScroll: true }); b.setPointerCapture(e.pointerId); press(`${name}p${e.pointerId}`);
  };
  const release = e => releaseRoot(`${name}p${e.pointerId}`);
  b.onpointerup = release; b.onpointercancel = release; b.onlostpointercapture = release;
  b.onkeydown = e => {
    if (!['Enter', ' '].includes(e.key) || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    e.preventDefault(); e.stopPropagation(); if (!e.repeat) press(`${name}enter`);
  };
  b.onkeyup = e => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); releaseRoot(`${name}enter`); } };
  b.onblur = () => releaseRoot(`${name}enter`);
}
for (let i = 0; i < 7; i++) {
  const bank = button('', null); bank.dataset.bank = i;
  wireMusicPad(bank, `bank${i}`, id => {
    editingBank = i; const c = project.bank[i]; holdChord(id, c.root, [...c.notes], 'bank', i);
  });
  $('bank-pads').append(bank); $('bank-slot').append(option(i, `Slot ${i + 1}`));
  const pad = button('', null); pad.dataset.degree = i;
  wireMusicPad(pad, `follow${i}`, id => holdFollower(id, i)); $('follower-pads').append(pad);
}
for (let i = 0; i < 16; i++) {
  $('guide-bars').append(option(i + 1, `${i + 1} bar${i ? 's' : ''}`));
  const step = button('', () => {
    const p = track().pattern, velocity = p.steps[i];
    p.steps[i] = velocity === 0 ? 76 : velocity < 100 ? 116 : 0; patternChanged();
  });
  step.dataset.step = i; $('pattern-steps').append(step);
}
function patternChanged() {
  const t = track(); cancelAuto(t.id);
  for (const h of held.values()) if (h.trackId === t.id) {
    releaseVoices(h); h.step = 0; h.next = engine.now + .015; h.origin = h.next;
    if (h.ready && h.playable && holdMode(h) === 'chord') startSustain(h);
  }
  save(); renderMusic();
}
$('track-role').onchange = () => { quiet(); track().role = $('track-role').value; save(); renderMusic(); };
$('follower-register').onchange = () => { quiet(); track().register = +$('follower-register').value; save(); renderMusic(); };
for (const [id, key] of [['pattern-enabled', 'enabled'], ['pattern-division', 'division'], ['pattern-gate', 'gate'], ['pattern-swing', 'swing']])
  $(id)[id.includes('gate') || id.includes('swing') ? 'oninput' : 'onchange'] = () => {
    track().pattern[key] = key === 'enabled' ? $(id).checked : +$(id).value; patternChanged();
  };
$('guide-enabled').onchange = () => {
  project.guide.enabled = $('guide-enabled').checked; cancelAuto(); harmonyChanged(); save(); renderMusic();
};
$('progression-enabled').onchange = () => {
  project.progression.enabled = $('progression-enabled').checked;
  cancelAuto(); harmonyChanged(); save(); renderMusic(); renderBankPlayback();
};
$('guide-bars').onchange = () => {
  const bars = +$('guide-bars').value;
  if (project.guide.events.some(e => e.beat >= bars * 4)) {
    $('guide-bars').value = project.guide.bars; status('This would discard guide changes. Clear the guide first or keep a longer loop.'); return;
  }
  project.guide.bars = bars; cancelAuto(); refreshGuide(); save();
};
$('clear-guide').onclick = () => {
  if (recording) { status('Finish the take before clearing harmony.'); return; }
  project.guide.events = []; project.guide.initial = copyChord(activeGuide);
  cancelAuto(); save(); renderMusic(); status('Guide changes cleared. Recorded notes and bank chords are unchanged.');
};
function renderBankEditor() {
  const c = project.bank[editingBank]; $('bank-slot').value = editingBank;
  $('bank-name').value = c.name; $('bank-root').value = c.root; $('bank-notes').value = c.notes.join(', '); $('bank-error').textContent = '';
}
$('edit-bank').onclick = () => { releaseHeld(); renderBankEditor(); $('bank-editor').showModal(); };
$('close-bank').onclick = () => $('bank-editor').close();
$('bank-slot').onchange = () => { editingBank = +$('bank-slot').value; renderBankEditor(); };
$('bank-capture').onclick = () => { $('bank-root').value = activeGuide.root; $('bank-notes').value = activeGuide.notes.join(', '); };
$('bank-form').onsubmit = e => {
  e.preventDefault();
  try {
    const text = $('bank-notes').value.trim(), parts = text.split(/[,\s]+/);
    if (!text || parts.some(p => !/^\d+$/.test(p))) throw new Error('Enter comma-separated MIDI note numbers, such as 60, 64, 67.');
    const c = { name: $('bank-name').value.trim(), root: +$('bank-root').value, notes: parts.map(Number) };
    if (!c.name || c.name.length > 40) throw new Error('Give the chord a name of 1–40 characters.');
    validateChord(c); project.bank[editingBank] = c; cancelAuto(); harmonyChanged(); save(); renderMusic(); $('bank-editor').close();
    status(`Saved chord in slot ${editingBank + 1}.`);
  } catch (error) { $('bank-error').textContent = error.message; }
};
PRESETS.forEach((p, index) => $('preset').append(option(index, p.name)));
for (let i = 1; i <= 16; i++) $('bars').append(option(i, `${i} bar${i === 1 ? '' : 's'}`));
$('add-track').onclick = () => {
  if (project.tracks.length >= 16) return;
  const t = addTrack(project); selectTrack(t.id); save();
};
$('play').onclick = () => {
  if (playing) { stopTransport(); status('Transport stopped.'); }
  else startTransport().catch(error => status(error.message));
};
$('stop').onclick = () => { stopTransport(); status('Stopped and rewound.'); };
$('record').onclick = () => toggleRecording().catch(error => status(error.message));
$('tempo').onchange = () => {
  const value = Number($('tempo').value);
  if (!Number.isFinite(value) || value < 40 || value > 240) { $('tempo').value = project.tempo; status('Tempo must be between 40 and 240 BPM.'); return; }
  project.tempo = value; save();
};
$('project-name').onchange = () => { project.name = $('project-name').value.trim() || 'Untitled session'; save(); };
$('preset').onchange = () => { quiet(); track().preset = +$('preset').value; track().synth = { ...PRESETS[track().preset] }; save(); renderTracks(); renderSound(); };
$('bars').onchange = () => {
  quiet(); const t = track(); t.bars = +$('bars').value;
  t.notes = t.notes.filter(n => n.start < t.bars * 4).map(n => ({ ...n, duration: Math.min(n.duration, t.bars * 4 - n.start) }));
  save(); renderTracks(); renderRoll();
};
$('grid').onchange = () => { grid = +$('grid').value; renderRoll(); save(); };
$('voice-down').onclick = () => { voicing = Math.max(-4, voicing - 1); harmonyChanged(); save(); };
$('voice-up').onclick = () => { voicing = Math.min(4, voicing + 1); harmonyChanged(); save(); };
for (const id of ['bass', 'key-mode', 'key-root', 'key-scale', 'performance']) $(id).onchange = () => { harmonyChanged(); save(); };
for (const id of ['loop', 'overdub', 'count-in']) $(id).onchange = save;
$('slop').oninput = () => { $('slop-value').textContent = `${$('slop').value}%`; save(); };
for (const type of ['input', 'change']) mixSheet.root.addEventListener(type, event => {
  const key = event.target?.dataset?.mixKey;
  if (!key) return;
  const value = mixSheet.mix.values()[key];
  if (key === 'reverbPreset') { if (value) effectsState.reverbPreset = value; else delete effectsState.reverbPreset; }
  else { effectsState[key] = value; if (key === 'reverbType') delete effectsState.reverbPreset; }
  updateEffects(); save(); mixLink.announce();
});
$('open-mix').hidden = false;
$('open-mix').onclick = event => mixSheet.open(event.currentTarget);
const mixLink = createAppLink({ app: 'harmony', getValues: () => mixSheet.mix.values(), apply: (key, value) => applyControl(mixSheet.mix, key, value) });
$('draw').onclick = () => { erase = false; $('draw').classList.add('active'); $('erase').classList.remove('active'); };
$('erase').onclick = () => { erase = true; $('erase').classList.add('active'); $('draw').classList.remove('active'); };
$('clear-notes').onclick = () => {
  if (recording?.trackId === selected) finishRecording();
  quiet(); track().notes = []; selectedNote = null; save(); renderRoll();
};
$('apply-note').onclick = () => {
  if (!canEditNotes()) return;
  const n = track().notes.find(n => n.id === selectedNote);
  if (!n) return;
  const values = ['note-pitch', 'note-start', 'note-length', 'note-velocity'].map(id => +$(id).value);
  if (values.some(v => !Number.isFinite(v)) || values[2] <= 0) { status('Enter valid note values and a positive length.'); return; }
  quiet(); putNote(track(), { ...n, pitch: values[0], start: values[1], duration: values[2], velocity: values[3] }, grid);
  save(); renderRoll();
};
$('delete-note').onclick = () => deleteSelected();
$('connect-midi').onclick = async () => {
  try {
    await engine.connectMidi();
    const refresh = () => {
      if (engine.output && engine.output.state === 'disconnected') { stopTransport(); engine.setOutput(''); status('MIDI device disconnected. All notes stopped.'); }
      const id = engine.output?.id || '';
      $('midi-output').replaceChildren(option('', 'No output selected'));
      for (const output of engine.access.outputs.values()) $('midi-output').append(option(output.id, output.name || 'MIDI output'));
      $('midi-output').value = id;
      $('midi-state').textContent = engine.access.outputs.size ? 'Choose an output, then set a track to MIDI or Both.' : 'Permission granted. No MIDI outputs found. Connect a device or configure an IAC bus.';
    };
    engine.access.onstatechange = refresh; refresh();
  } catch (error) { $('midi-state').textContent = `${error.name}: ${error.message}`; status(`MIDI: ${error.message} Internal sound remains available.`); }
};
$('midi-output').onchange = () => { quiet(); engine.setOutput($('midi-output').value); status(engine.output ? `MIDI output: ${engine.output.name}. Track channel and routing apply independently.` : 'MIDI output disconnected. Internal sound remains available.'); };
$('export').onclick = () => {
  const browserSaved = save();
  let url;
  try {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'bloom-project.json'; a.hidden = true; document.body.append(a);
    try { a.click(); } finally { a.remove(); }
    status(`Project file download requested. Use Open project to restore the .json file.${browserSaved ? ' Browser autosave is separate.' : ' Browser autosave failed; keep this file.'}`);
  } catch (error) { status(`Save failed: ${error.message}. ${browserSaved ? 'Your automatic browser copy is safe.' : 'Browser autosave also failed; keep this page open and retry.'}`); }
  finally { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); }
};
$('import').onclick = () => $('import-file').click();
$('import-file').onchange = async () => {
  const file = $('import-file').files[0];
  if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error('Project file exceeds 10 MB.');
    const next = upgradeMusic(refreshFactorySounds(validateProject(JSON.parse(await file.text()))));
    stopTransport(); dropStrips(); project = next; selected = project.tracks[0].id; armed = selected; selectedNote = null;
    restoreControls();
    const browserSaved = save();
    renderAll(); updateHarmony();
    status(browserSaved ? 'Project opened and saved in this browser.' : 'Project opened, but browser autosave failed. Keep your project file.');
  } catch (error) { status(`Import failed: ${error.message} Current project is unchanged.`); }
  $('import-file').value = '';
};
let pendingMidi = null, pendingChords = null;
function downloadFile(bytes, type, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type })), a = document.createElement('a');
  try {
    a.href = url; a.download = name; a.hidden = true; document.body.append(a); a.click();
  } finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
$('midi-export').onclick = () => {
  try {
    if (recording) throw new Error('Finish recording before exporting MIDI.');
    if (!project.tracks.some(t => t.notes.length)) throw new Error('Record a part or draw notes before exporting MIDI. Live patterns and harmony controls must be recorded first.');
    downloadFile(exportMidi(project), 'audio/midi', 'bloom-notes.mid');
    status('MIDI download requested: stored notes, tempo and channels from all tracks, including muted tracks. Save keeps the complete project.');
  } catch (error) { status(`MIDI export failed: ${error.message}`); }
};
$('midi-import').onclick = () => $('midi-file').click();
$('close-midi').onclick = () => $('midi-preview').close();
function midiFitProblem(data) {
  if (!data.tracks.length) return 'This file has no musical tracks to import.';
  if (data.tracks.length > 16) return 'More than 16 tracks. Split or reduce the file in a MIDI editor.';
  const end = Math.max(data.endBeat, ...data.tracks.map(t => t.endBeat));
  if (end > 64 + 1e-8) return 'Longer than 16 bars (64 quarter-note beats). Trim or split the file in a MIDI editor; nothing will be cut automatically.';
  if (data.tracks.some(t => t.notes.length > 10000)) return 'A track exceeds 10,000 notes. Split or simplify it before importing.';
  if (data.tracks.some(t => t.name.length > 80)) return 'A track name exceeds 80 characters. Shorten it in a MIDI editor.';
  if (data.tempoChanges.some(t => Math.abs(t.bpm - data.tempo) > .0001))
    return 'Variable tempo is not supported for note import. Export a constant-tempo MIDI file, or use this file only for bank chords.';
  return '';
}
$('midi-file').onchange = async () => {
  const file = $('midi-file').files[0];
  if (!file) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error('MIDI file exceeds 16 MB. Split or reduce it first.');
    const data = parseMidi(await file.arrayBuffer()); pendingMidi = data; pendingChords = null;
    let chordError = '';
    try { pendingChords = chordsFromMidi(data.tracks); } catch (error) { chordError = error.message; }
    const notes = data.tracks.reduce((sum, t) => sum + t.notes.length, 0), end = data.endBeat;
    $('midi-summary').textContent = `${data.tracks.length} tracks · ${notes} notes · ${end.toFixed(2)} beats · ${data.tempo.toFixed(2)} BPM. Nothing changes until you choose an action.`;
    $('midi-warnings').replaceChildren();
    for (const warning of [...data.warnings, ...(chordError ? [chordError] : [])]) {
      const li = document.createElement('li'); li.textContent = warning; $('midi-warnings').append(li);
    }
    const problem = midiFitProblem(data), room = project.tracks.length + data.tracks.length <= 16;
    $('midi-fit').textContent = problem || (room ? 'Add preserves existing tracks. Replace explicitly replaces track notes, roles and patterns; bank, effects and controls remain.' :
      'Adding would exceed 16 tracks. Replace tracks explicitly, or free tracks first. Bank, effects and controls remain.');
    $('midi-add').disabled = !!problem || !room; $('midi-replace').disabled = !!problem;
    const validTempo = data.tempo >= 40 && data.tempo <= 240;
    $('midi-use-tempo').checked = validTempo && !project.tracks.some(t => t.notes.length);
    $('midi-use-tempo').disabled = !validTempo;
    $('midi-tempo-label').textContent = validTempo ? `Use file tempo (${data.tempo.toFixed(2)} BPM); otherwise keep ${project.tempo} BPM` :
      `File tempo is outside 40–240 BPM; importing will use ${project.tempo} BPM`;
    const count = pendingChords?.chords.length || 0;
    $('midi-bank').disabled = !count; $('midi-bank').textContent = `Fill first ${count} bank slots`;
    if (count) {
      const li = document.createElement('li');
      li.textContent = `${pendingChords.more ? 'Only the first seven' : count} distinct overlapping note groups become bank chords, with lowest-note roots. Channel 10 is excluded. Other bank slots stay unchanged.`;
      $('midi-warnings').append(li);
    }
    $('midi-error').textContent = ''; releaseHeld(); $('midi-preview').showModal();
  } catch (error) { status(`MIDI import failed: ${error.message} Current project is unchanged.`); }
  $('midi-file').value = '';
};
function applyMidi(replace) {
  try {
    if (!pendingMidi) throw new Error('Choose a MIDI file first.');
    const problem = midiFitProblem(pendingMidi);
    if (problem) throw new Error(problem);
    if (!replace && pendingMidi.tracks.length + project.tracks.length > 16) throw new Error('Adding would exceed 16 tracks.');
    const tracks = pendingMidi.tracks.map((source, i) => {
      const t = createTrack((replace ? 0 : project.tracks.length) + i);
      t.name = source.name; t.channel = source.channel;
      t.bars = Math.max(1, Math.ceil(Math.max(source.endBeat, ...source.notes.map(n => n.start + n.duration)) / 4 - 1e-8));
      t.notes = source.notes.map(n => ({ ...n, id: uid() })); return t;
    });
    const tempo = $('midi-use-tempo').checked ? pendingMidi.tempo : project.tempo;
    const next = { ...project, tempo, tracks: replace ? tracks : [...project.tracks, ...tracks] };
    validateProject(next);
    stopTransport(); if (replace) dropStrips(); project = next; selected = tracks[0].id; armed = selected; selectedNote = null;
    const browserSaved = save(); renderAll(); updateHarmony(); $('midi-preview').close();
    status(`MIDI tracks ${replace ? 'replaced' : 'added'} with editable notes.${browserSaved ? ' Saved in this browser.' : ' Browser autosave failed; use Save for a project file.'}`);
  } catch (error) { $('midi-error').textContent = error.message; }
}
$('midi-add').onclick = () => applyMidi(false);
$('midi-replace').onclick = () => applyMidi(true);
$('midi-bank').onclick = () => {
  if (!pendingChords?.chords.length) return;
  pendingChords.chords.forEach((c, i) => { project.bank[i] = { ...c, notes: [...c.notes] }; });
  const saved = save(); renderMusic(); $('midi-preview').close();
  status(`Filled ${pendingChords.chords.length} bank slots. Track notes are unchanged.${saved ? '' : ' Browser autosave failed; use Save for a project file.'}`);
};
$('help').onclick = () => $('guide').showModal();
$('close-guide').onclick = () => $('guide').close();
const bindings = [], computerHolds = new Map();
function bindKey(code, key, label, selector, press, release, kind = 'action') {
  bindings.push({ code, key, press, release, kind });
  document.querySelectorAll(selector).forEach(control => {
    const hint = control.matches('input,select') ? control.closest('label') : control;
    hint.classList.add('keymap-target');
    hint.dataset.keyHint = [hint.dataset.keyHint, label].filter(Boolean).join(' ');
    control.setAttribute('aria-keyshortcuts', [control.getAttribute('aria-keyshortcuts'), key === ' ' ? 'Space' : key].filter(Boolean).join(' '));
  });
}
keys.forEach((key, index) => bindKey(`Key${key.toUpperCase()}`, key, key.toUpperCase(), `[data-root="${index}"]`,
  () => holdRoot(`k${index}`, index), () => releaseRoot(`k${index}`), 'root'));
[['KeyB', 'b'], ['KeyN', 'n'], ['KeyM', 'm'], ['Comma', ','], ['Period', '.'], ['Semicolon', ';'], ['Quote', "'"]]
  .forEach(([code, key], degree) => bindKey(code, key, key.toUpperCase(), `[data-degree="${degree}"]`,
    () => holdFollower(`f${degree}`, degree), () => releaseRoot(`f${degree}`), 'root'));
for (const [key, q] of [['z', 'major'], ['x', 'minor'], ['c', 'suspended'], ['v', 'diminished']]) {
  const code = `Key${key.toUpperCase()}`;
  bindKey(code, key, key.toUpperCase(), `[data-quality="${q}"]`,
    () => { temporaryQuality.set(code, q); harmonyChanged(); },
    () => { temporaryQuality.delete(code); harmonyChanged(); }, 'quality');
}
['sixth', 'seventh', 'maj7', 'ninth'].forEach((color, i) => {
  const key = String(i + 1), code = `Digit${key}`;
  bindKey(code, key, key, `[data-color="${color}"]`,
    () => { temporaryColors.set(code, color); harmonyChanged(); },
    () => { temporaryColors.delete(code); harmonyChanged(); }, 'color');
});
bindKey('BracketLeft', '[', '[', '#voice-down', () => $('voice-down').click());
bindKey('BracketRight', ']', ']', '#voice-up', () => $('voice-up').click());
function moveOption(id, delta) {
  const control = $(id);
  control.selectedIndex = clamp(control.selectedIndex + delta, 0, control.options.length - 1);
  control.dispatchEvent(new Event('change'));
}
bindKey('Minus', '-', '−', '#bass', () => moveOption('bass', -1));
bindKey('Equal', '=', '=', '#bass', () => moveOption('bass', 1));
['chord', 'arp', 'strum', 'rhythm', 'harp'].forEach((mode, i) => {
  const key = String(i + 5);
  bindKey(`Digit${key}`, key, key, '#performance', () => {
    $('performance').value = mode; $('performance').dispatchEvent(new Event('change'));
  });
});
bindKey('KeyK', 'k', 'K', '#key-mode', () => $('key-mode').click());
for (const [key, delta] of [['o', -10], ['p', 10]]) bindKey(`Key${key.toUpperCase()}`, key, key.toUpperCase(), '#slop', () => {
  $('slop').value = clamp(+$('slop').value + delta, 0, 100);
  $('slop').dispatchEvent(new Event('input'));
});
bindKey('Space', ' ', 'Space', '#play', () => $('play').click());
bindKey('KeyR', 'r', 'R', '#record', () => $('record').click());
bindKey('Escape', 'Escape', 'Esc', '#stop', () => $('stop').click());
$('keymap-toggle').onclick = () => {
  const visible = document.body.classList.toggle('show-keymap');
  $('keymap-toggle').setAttribute('aria-pressed', visible);
  $('keymap-toggle').setAttribute('aria-label', `${visible ? 'Hide' : 'Show'} keyboard map`);
  $('keymap-toggle').title = `${visible ? 'Hide' : 'Show'} keyboard map (/)`;
};
bindKey('Slash', '/', '/', '#keymap-toggle', () => $('keymap-toggle').click());
function keyboardBinding(e) {
  return bindings.find(b => e.code ? b.code === e.code : b.key.toLowerCase() === e.key.toLowerCase());
}
function typing(e) {
  return e.target instanceof Element && (e.target.isContentEditable ||
    e.target.closest('input,select,textarea,dialog,[role="textbox"],#note-editor,#harmony-timeline,#chord-editor') ||
    (e.target.closest('#roll') && !['Delete', 'Backspace'].includes(e.key)));
}
function releaseComputerHolds() {
  const harmonyHeld = [...computerHolds.values()].some(b => b.kind === 'quality' || b.kind === 'color');
  for (const binding of computerHolds.values()) if (binding.kind === 'root') binding.release();
  for (const code of computerHolds.keys()) { temporaryQuality.delete(code); temporaryColors.delete(code); }
  computerHolds.clear();
  if (harmonyHeld) harmonyChanged();
}
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && (timelineDrag || e.target instanceof Element && e.target.closest('#harmony-timeline,#chord-editor'))) {
    e.preventDefault(); stopTransport(); return;
  }
  if (['Meta', 'Control', 'Alt'].includes(e.key)) { releaseComputerHolds(); return; }
  if (e.defaultPrevented || typing(e) || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if ((e.code === 'Space' || e.key === ' ') && e.target instanceof Element && e.target.closest('button,a,.track')) return;
  const binding = keyboardBinding(e);
  if (binding) {
    e.preventDefault();
    if (!e.repeat && !computerHolds.has(binding.code)) {
      computerHolds.set(binding.code, binding); binding.press();
    }
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
});
window.addEventListener('keyup', e => {
  const binding = keyboardBinding(e);
  if (!binding || !computerHolds.has(binding.code)) return;
  computerHolds.delete(binding.code); binding.release?.();
});
function safetyStop() {
  stopTransport(); releaseComputerHolds();
  temporaryQuality.clear(); temporaryColors.clear(); updateHarmony();
}
window.addEventListener('blur', safetyStop);
document.addEventListener('visibilitychange', () => { if (document.hidden) { safetyStop(); status('Paused because the page was hidden. Press Play to resume safely.'); } });
window.addEventListener('pagehide', safetyStop);
window.addEventListener('resize', () => renderRoll());
setInterval(scheduler, 25);
requestAnimationFrame(animation);
restoreControls(); renderAll(); updateHarmony();
$('roll-scroll').scrollTop = TOP + (HIGH - 72) * ROW;

// Suite hosting: the suite's transport bar owns Play/Stop and tempo; this app follows it.
{
  const host = suiteHost();
  if (host) {
    let internal = false;
    $('play').addEventListener('click', event => { if (!internal) { event.stopImmediatePropagation(); host.toggle(); } }, true);
    $('tempo').readOnly = true; $('tempo').style.pointerEvents = 'none';
    const style = document.createElement('style');
    style.textContent = '#open-mix, .mix-open { display: none !important; }';
    document.head.append(style);
    window.__kiinSuite = {
      id: 'harmony',
      prepare: () => enableAudio(),
      get playing() { return playing; },
      get tempo() { return project.tempo; },
      setTempo(bpm) { if (project.tempo !== bpm) { $('tempo').value = bpm; $('tempo').onchange(); } },
      toggle() { internal = true; try { $('play').click(); } finally { internal = false; } },
      tracks: () => project.tracks.map(t => ({ id: t.uuid || t.id, name: t.name })),
    };
    host.register(window.__kiinSuite);
  }
}
