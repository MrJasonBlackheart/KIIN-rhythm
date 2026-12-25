import { TH_PATTERNS } from './triphop.js?v=980d7b2';
import { createMeterState, stepMeter, dbToFraction, METER_HOT, METER_FLOOR } from './meter.js?v=980d7b2';
import { AUTOMATION_PARAMS, trackParam, writeAutomation, clearAutomation, hasAutomation, midiTargets, EFFECT_SLIDERS, createState, VOICES, addTrack, removeTrack, renameTrack, trackName, voiceOf, isExtraTrack, MAX_TRACKS, STEPS, MAX_BARS, MAX_DURATION, STYLES, setLength, setLocked, switchPattern, clonePattern, PATTERNS, positionAt, randomize, applyTripHopPattern, MICRO_MS, notesInBar, makeNote, setNoteTime, setGrid, gridInterval, selectionUnits, resizeNote, selectNote, selectBar, setStepSelection, selectedInBar, noteStep, selectionCount, isTrackAudible, validateProject, projectJSON, ensureTrackUuids, renderedNoteTime, uid, fillLibrary, ensureFillTracks } from './core.js?v=980d7b2';
import { FILL_ROLES, FILL_LIMITS } from './triphop.js?v=980d7b2';
import { DrumEngine, soundDuration, soundLengths } from './audio.js?v=980d7b2';
import { suiteHost } from './mixer.js?v=980d7b2';
import { MidiOutput } from './midi.js?v=980d7b2';
import { loadKitSamples } from './kits.js?v=980d7b2';
import { MidiLearn, describeMessage } from './midi-learn.js?v=980d7b2';
import { MidiClockSync } from './midi-clock.js?v=980d7b2';
import { onLongPress, onDoubleTap, unlockAudioOnFirstGesture } from './input.js?v=980d7b2';
import { download, encodeMidi, encodeWav } from './files.js?v=980d7b2';

let state = createState(Math.random, { blank: true });
const $ = selector => document.querySelector(selector);
const play = $('#play');
const rows = [];
let selecting = false;
let zoom = 1;
let currentTick = null;
let starting = false;
let editorIndex = 0;
let controllerId = '';
let fileBusy = false;
let selectionDrag = null;
let dragFrame = null;
let suppressPointerClick = false;
let suppressClickTimer = null;
const notePopover = $('#note-popover');
let noteMenu = null;
let noteHold = null;
let heldClick = null;
let heldClickTimer = null;
let touchSelectionUntil = 0;
let noteGesture = null;
let trackMenu = null;
let effectGesture = null;
let pageActive = true;

function notify(text, error = false) {
  $('#message').textContent = text;
  $('#message').classList.toggle('error', error);
}
function action(selector, event, handler) {
  const element = typeof selector === 'string' ? $(selector) : selector;
  element.addEventListener(event, async event => {
    try { await handler(event); }
    catch (error) { notify(error.message, true); }
  });
}

// KIIN / Mix: every effect control lives in the shared Mix sheet. If it cannot load, inert controls keep the app running.
let mixSheet = null, mixUi = null;
try {
  mixUi = await import('./shared/mixer-ui/mix-ui.js?v=980d7b2');
  mixSheet = mixUi.createMixSheet('rhythm');
} catch (error) {
  const hidden = document.createElement('div');
  hidden.hidden = true;
  for (const id of ['reverbType', 'reverbPreset', 'reverbDecay', 'delayTime', 'delayFeedback', 'delayDark', 'tapeSat', 'tapeWow', 'crush', 'noise', 'vinyl', 'limiter']) {
    const label = document.createElement('label');
    label.append(`${id} `);
    const out = document.createElement('output'); out.id = `${id}-value`;
    const input = document.createElement(id === 'reverbType' || id === 'reverbPreset' ? 'select' : 'input');
    input.id = id; if (input.tagName === 'INPUT') input.type = id === 'limiter' ? 'checkbox' : 'range';
    if (input.type === 'range') { input.min = id === 'reverbDecay' ? 0.1 : id === 'delayTime' ? 0.05 : 0; input.max = id === 'reverbDecay' ? 5 : id === 'delayTime' ? 1 : id === 'delayFeedback' ? 0.8 : 1; input.step = 0.01; }
    if (input.tagName === 'SELECT') input.append(new Option('room', 'room'), new Option('plate', 'plate'), new Option('hall', 'hall'));
    label.append(out, input); hidden.append(label);
  }
  document.body.append(hidden);
}
function number(selector, min, max, integer = false) {
  const value = $(selector).valueAsNumber;
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new Error(`Choose ${integer ? 'a whole number' : 'a number'} from ${min} to ${max} for ${$(selector).closest('label')?.textContent.trim() || selector}.`);
  return value;
}
const editedTrack = () => state.tracks[editorIndex];
const editedController = () => editedTrack().controllers.find(event => event.id === controllerId);

function copyBarInto(track, from, firstNew, lastNew) {
  const cloned = [], controllers = [];
  for (let target = firstNew; target < lastNew; target++) {
    if (target === from || track.notes.some(note => Math.floor(note.time / 4) === target)) continue;
    const shift = (target - from) * 4;
    for (const note of notesInBar(track, from)) cloned.push({ ...structuredClone(note), id: uid(), time: note.time + shift });
    for (const event of track.controllers.filter(event => Math.floor(event.time / 4) === from)) controllers.push({ ...structuredClone(event), id: uid(), time: event.time + shift });
  }
  track.notes.push(...cloned); track.controllers.push(...controllers);
}
function refreshBarSquares(index) {
  const track = state.tracks[index], playing = rows[index].playingBar ?? -1;
  rows[index].barSquares.forEach((square, bar) => {
    const inLoop = bar < track.bars, viewed = bar === track.editBar, now = inLoop && bar === playing;
    square.classList.toggle('in-loop', inLoop); square.classList.toggle('viewed', viewed); square.classList.toggle('playing', now);
    const label = `${trackName(track)} bar ${bar + 1}, ${inLoop ? 'in loop' : 'not in loop'}${viewed ? ', viewing' : ''}${now ? ', playing' : ''}`;
    square.setAttribute('aria-label', label);
    square.setAttribute('aria-pressed', String(inLoop));
    if (viewed) square.setAttribute('aria-current', 'true'); else square.removeAttribute('aria-current');
    if (selecting && inLoop) square.title = `Bar ${bar + 1}: click to select its notes, Option/Alt-click to view it`;
    else square.title = inLoop ? `Bar ${bar + 1}: click to view${bar ? `, ${/Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl'}-click to end the loop before it` : ''}` : `Bar ${bar + 1}: click to extend the loop to this bar`;
  });
}
const meterState = createMeterState(), meterRows = [...document.querySelectorAll('#meter .meter-row')];
let meterFrame = 0;
function drawMeter() {
  meterFrame = 0;
  const readings = engine.running ? engine.master?.meter?.read() : null;
  const moving = stepMeter(meterState, readings);
  meterState.channels.forEach((channel, index) => {
    const [fill, hold] = meterRows[index].children;
    fill.style.transform = `scaleX(${dbToFraction(channel.level)})`;
    hold.style.setProperty('--h', dbToFraction(channel.hold));
    meterRows[index].classList.toggle('hot', channel.hold >= METER_HOT);
  });
  const top = Math.max(...meterState.channels.map(channel => channel.level)), meter = $('#meter');
  meter.setAttribute('aria-valuenow', String(Math.round(top)));
  meter.setAttribute('aria-valuetext', top <= METER_FLOOR ? 'Silent' : `${Math.round(top)} dB`);
  if (moving || engine.running) meterFrame = requestAnimationFrame(drawMeter);
}
function startMeter() { if (!meterFrame && engine.master?.meter) meterFrame = requestAnimationFrame(drawMeter); }

function showPosition(tick) {
  currentTick = tick;
  if (tick !== null) startMeter();
  updateFillStatus();
  let changed = false;
  state.tracks.forEach((track, index) => {
    const shown = tick === null ? null : engine.sourceTick(track, tick);
    const cycle = tick === null ? 0 : Math.floor(shown / (track.bars * STEPS));
    if (rows[index].cycle !== cycle) { rows[index].cycle = cycle; renderNotes(index); changed = true; }
    const position = tick === null ? null : positionAt(track, shown);
    rows[index].position.textContent = position ? `PLAYING ${String(position.bar + 1).padStart(2, '0')} / ${String(track.bars).padStart(2, '0')} BARS` : `${track.bars} ${track.bars === 1 ? 'BAR' : 'BARS'} / STOPPED`;
    rows[index].position.classList.toggle('playing', position !== null);
    const playingBar = position ? position.bar : null;
    if (rows[index].playingBar !== playingBar) { rows[index].playingBar = playingBar; refreshBarSquares(index); }
    rows[index].steps.forEach((button, step) => button.classList.toggle('current', Boolean(position && position.bar === track.editBar && Math.floor(position.step * state.grid / STEPS) === step)));
    rows[index].playhead.hidden = !position || position.bar !== track.editBar;
    if (hasAutomation(track)) liveDials(index, position ? tick / 4 : null);
    if (position) rows[index].playhead.style.left = `${position.step / STEPS * 100}%`;
  });
  if (changed) refreshNoteMenu();
}
function updateTransport() {
  play.classList.toggle('playing', Boolean(engine.running || starting));
  play.innerHTML = engine.running || starting ? '<svg viewBox="0 0 24 24" width="17.6" height="17.6" aria-hidden="true" focusable="false"><rect x="6" y="6" width="12" height="12" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24" width="17.6" height="17.6" aria-hidden="true" focusable="false"><path d="M7 5v14l11-7z" fill="currentColor"/></svg>';
  play.setAttribute('aria-label', engine.running || starting ? 'Stop' : 'Play');
}
const midi = new MidiOutput(() => { refreshRoutes(); refreshSync(); if (pageActive) { midiLearn.attach(midi.access); clock.attach(midi.access); } }, error => notify(error.message, true));
const engine = new DrumEngine(state, showPosition, error => { starting = false; updateTransport(); notify(error.message, true); }, midi);
const mappingControls = new Map();
const fillUi = { sig: '', editId: 'FL-01', status: '' };
const midiLearn = new MidiLearn({
  onValue: (target, raw, meta) => {
    const control = mappingControls.get(target);
    if (!control || fileBusy || control.element.disabled) return;
    try {
      if (control.padId) { if (meta.rising && !meta.learned) hitPad(control.padId, meta.type === 'note' ? raw : 100); return; }
      if (control.apply) control.apply(raw);
      else if (meta.rising && !meta.learned) control.element.click();
    } catch (error) { notify(`MIDI control failed: ${error.message}`, true); }
  },
  onChange: change => {
    state.midiBindings = midiLearn.bindings.map(binding => ({ ...binding }));
    refreshMidiMapping();
    if (change.reason === 'binding') notify(`Mapped ${mappingControls.get(change.target).label}.${change.replacedTarget ? ` This controller was reassigned from ${mappingControls.get(change.replacedTarget).label}.` : ''}`);
    if (change.reason === 'unmap') notify(`${mappingControls.get(change.target).label} unmapped.`);
  },
  onError: error => notify(error.message, true),
  shouldIgnore: (input, data, timestamp) => fileBusy || midi.isOwnEcho(input, data, timestamp),
  onActivity: (input, data) => { lastMidiMessage = `${input.name || 'MIDI input'}: ${describeMessage(data)}`; $('#midi-last').textContent = lastMidiMessage; },
});
let lastMidiMessage = '', midiProblem = '';
const clock = new MidiClockSync({
  getTempo: () => state.tempo,
  onTempo: tempo => { engine.changeTempo(tempo); $('#tempo').value = state.tempo; refreshTargets(); refreshNoteMenu(); },
  onTransport: command => {
    if (command === 'stop') { if (engine.running || starting) play.click(); }
    else if (command === 'start' && engine.running) engine.rewind();
    else if (!engine.running && !starting) play.click();
  },
  onChange: () => refreshSync(),
  onError: error => notify(error.message, true),
});
let lastSyncText = '';
function refreshSync() {
  const midiMode = clock.enabled, select = $('#sync-input'), status = $('#sync-status');
  $('#sync-source').value = midiMode ? 'midi' : 'internal';
  $('#sync-input-label').hidden = !midiMode;
  $('#tempo').disabled = midiMode;
  status.hidden = !midiMode;
  status.dataset.state = clock.status;
  const options = [new Option(clock.inputs.length ? 'Choose input' : 'No MIDI input', '')];
  options.push(...clock.inputs.map(port => new Option(port.name || 'MIDI input', port.id)));
  if (clock.inputId && !options.some(option => option.value === clock.inputId)) options.push(new Option('Unavailable input', clock.inputId));
  if (options.map(option => option.value + option.text).join() !== [...select.options].map(option => option.value + option.text).join()) select.replaceChildren(...options);
  select.value = clock.inputId;
  const text = {
    off: '', 'no-input': 'Choose a clock input', waiting: 'Waiting for clock...', disconnected: 'Input disconnected',
    lost: `Clock lost - holding ${state.tempo} BPM`, locked: `Synced ${clock.bpm?.toFixed(1)} BPM`,
  }[clock.status];
  if (text !== lastSyncText) { status.textContent = text; lastSyncText = text; }
}
setInterval(() => clock.check(), 250);
action('#sync-source', 'change', async event => {
  const useMidi = event.target.value === 'midi';
  if (!useMidi) { clock.setSource(false); refreshSync(); notify('Tempo is internal again.'); return; }
  clock.setSource(true);
  refreshSync();
  try {
    engine.ensureContext().resume().catch(() => {});
    await connectMidi();
    if (!clock.inputId && clock.inputs.length === 1) clock.setSource(true, clock.inputs[0].id);
    notify(clock.inputs.length ? 'Choose the MIDI input that carries the external clock.' : 'MIDI is connected, but no input is available. Attach a device or virtual MIDI port sending clock.', !clock.inputs.length);
  } catch (error) { clock.setSource(false); refreshSync(); throw new Error(`MIDI clock needs MIDI access (${error.name}): ${error.message}`); }
  refreshSync();
});
action('#sync-input', 'change', event => { clock.setSource(true, event.target.value); refreshSync(); });
let midiConnecting = null;
async function connectMidi() {
  if (!midi.access) {
    if (!midiConnecting) midiConnecting = midi.connect().finally(() => { midiConnecting = null; });
    await midiConnecting;
  }
  if (!pageActive) { midi.destroy(); throw new Error('The page was closed before MIDI connected.'); }
  midiLearn.attach(midi.access);
  clock.attach(midi.access);
}
function addMidiMapping(target, element, label, apply) {
  const host = document.createElement('span'); host.className = 'midi-map-host'; host.dataset.midiTarget = target;
  element.before(host); host.append(element);
  const overlay = document.createElement('button'); overlay.type = 'button'; overlay.className = 'midi-map-arm'; overlay.hidden = true;
  const source = document.createElement('span'), value = document.createElement('span');
  source.className = 'midi-map-source'; overlay.append(source, value);
  const unmap = document.createElement('button'); unmap.type = 'button'; unmap.className = 'midi-unmap'; unmap.textContent = 'X'; unmap.hidden = true;
  unmap.setAttribute('aria-label', `Unmap ${label}`);
  for (const button of [overlay, unmap]) button.addEventListener('pointerdown', event => event.stopPropagation());
  action(overlay, 'click', event => {
    event.preventDefault(); event.stopPropagation(); midiLearn.arm(target);
    if (!midiLearn.inputs.size) notify('No connected MIDI input. Connect MIDI in a supporting browser and attach a controller.', true);
  });
  action(unmap, 'click', event => { event.preventDefault(); event.stopPropagation(); midiLearn.unmap(target); overlay.focus({ preventScroll: true }); });
  host.append(overlay, unmap);
  mappingControls.set(target, { element, label, apply, overlay, unmap, source, value, tabIndex: element.getAttribute('tabindex') });
}
function refreshMidiMapping() {
  document.body.classList.toggle('midi-learning', midiLearn.learning);
  $('#midi-learn').setAttribute('aria-pressed', String(midiLearn.learning));
  $('#midi-learn-help').hidden = !midiLearn.learning;
  const names = [...midiLearn.inputs.values()].map(input => input.name || input.id);
  const status = names.length ? `${names.length} MIDI input${names.length === 1 ? '' : 's'} connected: ${names.join(', ')}.`
    : midiProblem || (midi.access ? 'No MIDI input connected. Plug in a controller; it is picked up automatically.' : 'MIDI is not connected yet.');
  if ($('#midi-input-status').textContent !== status) $('#midi-input-status').textContent = status;
  $('#midi-last').textContent = names.length ? lastMidiMessage || 'Last message: none yet. Move a knob or press a key.' : '';
  if ($('#midi-info') && midi.access) refreshRoutes();
  for (const [target, control] of mappingControls) {
    const binding = midiLearn.bindings.find(binding => binding.target === target);
    const armed = midiLearn.armed === target, raw = midiLearn.values.get(target);
    const input = binding && midiLearn.inputs.get(binding.inputId);
    const description = binding ? `${input?.name || binding.inputId}, channel ${binding.channel}, ${binding.type === 'cc' ? 'CC' : 'note'} ${binding.number}; MIDI value ${raw ?? 'not received'}${input ? '' : '; input disconnected'}` : 'Unmapped';
    control.overlay.hidden = !midiLearn.learning;
    control.unmap.hidden = !midiLearn.learning || !binding;
    if (midiLearn.learning) control.element.tabIndex = -1;
    else if (control.tabIndex === null) control.element.removeAttribute('tabindex');
    else control.element.setAttribute('tabindex', control.tabIndex);
    control.overlay.setAttribute('aria-pressed', String(armed));
    control.overlay.setAttribute('aria-label', `${control.label}: ${armed ? 'Move a MIDI control to learn. ' : ''}${description}. Click to ${binding ? 'relearn' : 'map'}.`);
    control.overlay.title = control.overlay.getAttribute('aria-label');
    control.source.textContent = '';
    control.value.textContent = '';
    control.overlay.classList.toggle('mapped', Boolean(binding));
  }
}
const noteLength = (track, note) => soundLengths(state, track, engine.samples.get(track.id), rows[state.tracks.findIndex(item => item.id === track.id)]?.cycle || 0)(note);
const noteTime = (track, note) => {
  const cycle = rows[state.tracks.findIndex(item => item.id === track.id)]?.cycle || 0;
  return renderedNoteTime(state, track, note, cycle) - cycle * track.bars * 4;
};
for (const style of STYLES) $('#style').add(new Option(style === 'Default' ? '(None)' : style, style));
// Genre -> its pattern list and loader. Genres absent here show no Pattern menu; add a genre's patterns as data.
const GENRE_PATTERNS = { 'Trip Hop': { patterns: TH_PATTERNS, load: applyTripHopPattern } };
let menuGenre = null;
function populatePatternMenu(genre) {
  if (menuGenre === genre) return;
  menuGenre = genre;
  const menu = $('#th-pattern');
  menu.replaceChildren(...(GENRE_PATTERNS[genre]?.patterns || []).map(pattern => new Option(pattern.name, pattern.id)));
}
// Remembers which Trip Hop pattern was loaded and what it looked like, so any later edit reads as "Custom".
let loadedPattern = null;
const patternFingerprint = () => JSON.stringify([state.tempo, state.swing, state.tracks.map(track => [track.bars, track.notes])]);
function refreshPatternMenu() {
  populatePatternMenu(state.style);
  if (!GENRE_PATTERNS[state.style]) return;
  const menu = $('#th-pattern'), custom = [...menu.options].find(option => option.value === 'custom');
  const matches = loadedPattern && loadedPattern.fingerprint === patternFingerprint();
  if (matches) { custom?.remove(); menu.value = loadedPattern.id; return; }
  if (!custom) menu.add(new Option('Custom', 'custom'));
  menu.value = 'custom';
}
// Mouse users get no focus ring; keyboard use brings it back.
addEventListener('pointerdown', () => document.documentElement.classList.add('using-mouse'), true);
addEventListener('keydown', () => document.documentElement.classList.remove('using-mouse'), true);

const escapeHtml = text => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
function buildRow(index) {
  const voice = { id: state.tracks[index].id, name: trackName(state.tracks[index]) };
  $('#export-target').add(new Option(`${voice.name} only / stem`, voice.id));
  const row = document.createElement('section');
  row.className = 'track';
  row.dataset.track = String(index);
  row.setAttribute('aria-label', `${voice.name} sequencer`);
  row.innerHTML = `<div><div class="voice-title"><button class="voice-name" aria-haspopup="dialog" aria-controls="track-popover" aria-expanded="false">${escapeHtml(voice.name)}</button></div><div class="track-controls"><button class="track-mute" aria-label="Mute ${escapeHtml(voice.name)}" title="Mute ${escapeHtml(voice.name)}" aria-pressed="false">M</button><button class="track-solo" aria-label="Solo ${escapeHtml(voice.name)}" title="Solo ${escapeHtml(voice.name)}" aria-pressed="false">S</button></div><span class="voice-note"></span></div><div class="step-lane"><div class="time-lane"><div class="steps" role="group" aria-label="${escapeHtml(voice.name)} timing grid"></div><div class="note-layer"></div><svg class="auto-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" hidden></svg><div class="playhead" aria-hidden="true" hidden></div></div><div class="row-bars" role="group" aria-label="${escapeHtml(voice.name)} bars for randomization"></div></div><div class="bar-controls"><div class="bar-grid" role="group" aria-label="${escapeHtml(voice.name)} bars"></div><span class="row-position visually-hidden"></span></div>`;
  action(row.querySelector('.voice-name'), 'click', () => openTrackMenu(index));
  for (const [selector, field] of [['.track-mute', 'muted'], ['.track-solo', 'soloed']]) {
    action(row.querySelector(selector), 'click', () => {
      const track = state.tracks[index];
      track[field] = !track[field];
      if (track[field]) track[field === 'muted' ? 'soloed' : 'muted'] = false;
      try { engine.updateAudibility(); }
      finally { refreshTargets(); }
    });
  }
  const pad = row.querySelector('.voice-name');
  const barSquares = Array.from({ length: MAX_BARS }, (_, bar) => {
    const square = document.createElement('button');
    square.type = 'button'; square.className = 'bar-square'; square.dataset.bar = String(bar);
    row.querySelector('.bar-grid').append(square);
    let longPressed = false, doubleTapped = false, firstTap = null;
    onLongPress(square, () => { square.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: selecting, metaKey: !selecting })); longPressed = true; });
    square.addEventListener('pointerdown', event => {
      longPressed = false; doubleTapped = false;
      if (event.pointerType === 'mouse') return;
      // Remember whether the bar existed before the first tap, so double-tapping an empty bar to add it never removes it again.
      if (!firstTap || performance.now() - firstTap.time > 350) firstTap = { time: performance.now(), active: bar < state.tracks[index].bars };
    });
    // Touch double-tap removes the bar, exactly like Cmd/Ctrl-click and long-press; the second tap's own click is swallowed.
    onDoubleTap(square, () => {
      const wasActive = firstTap?.active; firstTap = null;
      if (selecting || !wasActive || bar >= state.tracks[index].bars) return;
      doubleTapped = true;
      square.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
    });
    action(square, 'click', event => {
      const track = state.tracks[index];
      if (event.isTrusted && longPressed) { longPressed = false; return; }
      if (event.isTrusted && doubleTapped) { doubleTapped = false; return; }
      cancelNoteHold(); closeNoteMenu(false);
      if (selecting && !event.altKey) { if (bar < track.bars) { selectBar(state, bar, index); refreshTargets(); } return; }
      if (bar >= track.bars) {
        const before = (state.locked ? state.tracks : [track]).map(item => ({ item, bars: item.bars, from: item.editBar }));
        setLength(state, index, bar + 1);
        for (const { item, bars, from } of before) copyBarInto(item, from, bars, bar + 1);
        if (state.locked) engine.rewind();
        refresh();
        notify(state.locked ? `All loop lengths are now ${bar + 1} bars.` : `${voice.name} loop is now ${bar + 1} bars.`);
      } else if (event.metaKey || event.ctrlKey) {
        if (bar === 0) throw new Error('The loop needs at least one bar.');
        setLength(state, index, bar);
        if (state.locked) engine.rewind();
        refresh();
        notify(state.locked ? `All loop lengths are now ${bar} ${bar === 1 ? 'bar' : 'bars'}.` : `${voice.name} loop is now ${bar} ${bar === 1 ? 'bar' : 'bars'}. Hidden notes are kept.`);
      } else {
        for (const item of state.locked ? state.tracks : [track]) item.editBar = Math.min(bar, item.bars - 1);
        if (engine.loopMode) engine.retarget();
        refreshTargets();
        showPosition(currentTick);
        if (editorIndex === index) { controllerId = ''; refreshEditor(); }
      }
    });
    return square;
  });
  const barChips = Array.from({ length: MAX_BARS }, (_, bar) => {
    const button = document.createElement('button');
    button.className = 'bar-chip';
    button.dataset.bar = String(bar);
    button.textContent = String(bar + 1);
    button.setAttribute('aria-label', `Select ${voice.name} bar ${bar + 1} for randomization`);
    button.title = `${voice.name}: select bar ${bar + 1}`;
    button.addEventListener('click', () => { selectBar(state, bar, index); refreshTargets(); });
    row.querySelector('.row-bars').append(button);
    return button;
  });
  row.firstElementChild.classList.add('track-identity');
  const sends = document.createElement('div'); sends.className = 'track-sends';
  for (const effect of ['volume', 'pan', 'reverb', 'delay']) {
    const label = document.createElement('label'); label.className = 'send-control';
    const caption = document.createElement('span'); caption.textContent = { volume: 'Volume', pan: 'Pan', reverb: 'Reverb', delay: 'Delay' }[effect];
    const dial = document.createElement('button'); dial.type = 'button'; dial.className = 'send-dial'; dial.dataset.effect = effect;
    dial.setAttribute('role', 'slider'); dial.setAttribute('aria-label', effect === 'volume' || effect === 'pan' ? `${voice.name} ${effect}` : `${voice.name} ${effect} send`);
    dial.setAttribute('aria-valuemin', '0'); dial.setAttribute('aria-valuemax', '100'); dial.setAttribute('aria-orientation', 'vertical');
    const value = document.createElement('span'); value.className = 'dial-value'; dial.append(value);
    label.append(caption, dial); sends.append(label);
    action(dial, 'pointerdown', event => beginEffectGesture(event, index, effect, dial));
    action(dial, 'dblclick', event => { event.preventDefault(); setTrackSend(index, effect, DIAL_DEFAULTS[effect]); });
    onDoubleTap(dial, () => setTrackSend(index, effect, DIAL_DEFAULTS[effect]));
    action(dial, 'keydown', event => {
      const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
      if (!direction && !['Home', 'End'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const current = state.tracks[index][effect];
      setTrackSend(index, effect, event.key === 'Home' ? 0 : event.key === 'End' ? 100 : current + direction * (event.shiftKey ? 10 : 1));
    });
  }
  const overrides = document.createElement('span'); overrides.className = 'send-overrides'; overrides.hidden = true;
  row.firstElementChild.append(sends, overrides);
  rows.push({ row, pad, barSquares, sends, overrides, steps: [], notes: new Map(), barChips, timeline: row.querySelector('.time-lane'), layer: row.querySelector('.note-layer'), playhead: row.querySelector('.playhead'), name: row.querySelector('.voice-name'), mute: row.querySelector('.track-mute'), solo: row.querySelector('.track-solo'), position: row.querySelector('.row-position'), sound: row.querySelector('.voice-note') });
  $('#tracks').append(row);
  rebuildGrid(index);
}
function buildAllRows() {
  rows.length = 0;
  $('#tracks').replaceChildren();
  $('#export-target').replaceChildren(new Option('Audible mix / multitrack MIDI', 'all'));
  for (const target of [...mappingControls.keys()]) if (target.startsWith('track:')) mappingControls.delete(target);
  state.tracks.forEach((track, index) => buildRow(index));
  state.tracks.forEach((track, index) => {
    const row = rows[index], name = trackName(track);
    for (const effect of ['volume', 'pan', 'reverb', 'delay']) addMidiMapping(`track:${track.id}:${effect}`, row.sends.querySelector(`[data-effect="${effect}"]`), `${name} ${effect}`, raw => setTrackSend(index, effect, raw * 100 / 127));
    for (const control of ['mute', 'solo']) addMidiMapping(`track:${track.id}:${control}`, row[control], `${name} ${control}`);
    addMidiMapping(`track:${track.id}:pad`, row.pad, `${name} pad`);
    mappingControls.get(`track:${track.id}:pad`).padId = track.id;
  });
  $('#add-track').disabled = state.tracks.length >= MAX_TRACKS;
  $('#remove-track').disabled = state.tracks.length <= 1;
  $('#add-track').title = state.tracks.length >= MAX_TRACKS ? `Track limit reached (${MAX_TRACKS})` : 'Add a new track';
}
function removeTrackById(id) {
  const index = state.tracks.findIndex(track => track.id === id), name = trackName(state.tracks[index]);
  finishEffectGesture(null, true); finishNoteGesture(null, true); finishSelectionDrag(); cancelNoteHold(); closeNoteMenu(false); closeTrackMenu(false);
  removeTrack(state, id);
  engine.samples.delete(id);
  engine.updateAudibility();
  editorIndex = Math.min(editorIndex, state.tracks.length - 1); controllerId = '';
  midiLearn.setBindings(state.midiBindings);
  buildAllRows();
  refresh();
  notify(`${name} track removed.`);
}
buildAllRows();
function openNewTrackDialog() {
  if (state.tracks.length >= MAX_TRACKS) throw new Error(`A project can have at most ${MAX_TRACKS} tracks.`);
  closeNoteMenu(false); closeTrackMenu(false);
  $('#new-track-form').reset();
  $('#new-track-channel').value = String(state.tracks.length % 16 + 1);
  $('#new-track-bars').value = String(state.locked ? state.tracks[0].bars : 1);
  $('#new-track-bars').disabled = state.locked;
  $('#new-track-error').hidden = true;
  $('#new-track-dialog').showModal();
  $('#new-track-voice').focus({ preventScroll: true });
}
async function createTrackFromDialog() {
  const file = $('#new-track-file').files[0];
  const channel = number('#new-track-channel', 1, 16, true), bars = number('#new-track-bars', 1, 16, true);
  const reverb = number('#new-track-reverb', 0, 100, true), delay = number('#new-track-delay', 0, 100, true);
  let sample = null, buffer = null;
  if (file) {
    if (file.size > 5 * 1024 * 1024 || !file.size) throw new Error('Choose a non-empty sound file no larger than 5 MB.');
    buffer = await engine.decode(await file.arrayBuffer());
    sample = { name: file.name.slice(0, 160), data: await fileData(file) };
  }
  const track = addTrack(state, $('#new-track-voice').value, $('#new-track-name').value);
  track.kit = $('#new-track-kit').value; track.channel = channel; track.reverb = reverb; track.delay = delay;
  if (!state.locked && bars !== track.bars) setLength(state, state.tracks.length - 1, bars);
  if (sample) { track.sample = sample; track.useSample = true; engine.samples.set(track.id, buffer); }
  engine.updateAudibility();
  buildAllRows();
  refresh();
  return track;
}
for (const voice of VOICES) $('#new-track-voice').add(new Option(`${voice.name} - ${voice.note}`, voice.id));
action('#add-track', 'click', openNewTrackDialog);
action('#cancel-new-track', 'click', () => { $('#new-track-dialog').close(); $('#add-track').focus({ preventScroll: true }); });
action('#new-track-form', 'submit', async event => {
  event.preventDefault();
  const error = $('#new-track-error');
  error.hidden = true;
  try {
    const track = await createTrackFromDialog();
    $('#new-track-dialog').close();
    notify(`${trackName(track)} track added (MIDI channel ${track.channel}). Click a step to draw notes, or randomize it.`);
    $('#add-track').focus({ preventScroll: true });
  } catch (failure) { error.textContent = failure.message; error.hidden = false; }
});

const DIAL_DEFAULTS = { volume: 100, pan: 50, reverb: 0, delay: 0 };
const dialText = (effect, value) => effect === 'pan' ? (value === 50 ? 'C' : `${value < 50 ? 'L' : 'R'}${Math.abs(value - 50) * 2}`) : `${value}%`;
function refreshTrackSends(index) {
  const track = state.tracks[index], row = rows[index];
  for (const dial of row.sends.querySelectorAll('.send-dial')) {
    const effect = dial.dataset.effect, count = track.notes.filter(note => note[effect] !== undefined).length;
    dial.style.setProperty('--amount', track[effect]);
    dial.querySelector('.dial-value').textContent = dialText(effect, track[effect]);
    dial.setAttribute('aria-valuenow', String(track[effect]));
    dial.setAttribute('aria-valuetext', `${dialText(effect, track[effect])}${count ? `; ${count} saved note overrides` : ''}`);
    dial.title = `${trackName(state.tracks[index])} ${effect}: ${dialText(effect, track[effect])}. Drag up/down or use arrow keys; double-click to reset.${count ? ' Saved note overrides stay independent; open a note and choose Use track to reset one.' : ''}`;
  }
  refreshAutomationLines(index);
  const count = track.notes.filter(note => note.reverb !== undefined || note.delay !== undefined).length;
  row.overrides.hidden = !count;
  row.overrides.textContent = `${count} note ${count === 1 ? 'override' : 'overrides'}`;
  row.overrides.title = 'Saved note effects stay independent. Open a note and choose Use track to follow these dials.';
}
function setTrackSend(index, effect, amount) {
  const track = state.tracks[index], value = Math.max(0, Math.min(100, Math.round(amount)));
  if (track[effect] !== value) {
    track[effect] = value;
    recordAutomation(track, effect, value);
    engine.refreshPattern(new Set([track.id]));
  }
  refreshTrackSends(index); refreshNoteMenu();
}
function beginEffectGesture(event, index, effect, dial) {
  if (!event.isPrimary || event.button !== 0 || effectGesture) return;
  event.preventDefault(); event.stopPropagation();
  finishNoteGesture(null, true); finishSelectionDrag(); cancelNoteHold();
  effectGesture = { index, effect, dial, pointerId: event.pointerId, y: event.clientY, value: state.tracks[index][effect] };
  dial.focus({ preventScroll: true });
  try { dial.setPointerCapture(event.pointerId); }
  catch (error) { finishEffectGesture(null, true); throw error; }
}
function finishEffectGesture(event, cancel = false) {
  const drag = effectGesture;
  if (!drag || (event?.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
  effectGesture = null;
  if (cancel) setTrackSend(drag.index, drag.effect, drag.value);
  if (drag.dial.hasPointerCapture(drag.pointerId)) drag.dial.releasePointerCapture(drag.pointerId);
}
action(window, 'pointermove', event => {
  const drag = effectGesture;
  if (!drag || event.pointerId !== drag.pointerId) return;
  event.preventDefault();
  setTrackSend(drag.index, drag.effect, drag.value + drag.y - event.clientY);
});
window.addEventListener('pointerup', event => finishEffectGesture(event));
window.addEventListener('pointercancel', event => finishEffectGesture(event, true));
window.addEventListener('lostpointercapture', event => finishEffectGesture(event, true));
window.addEventListener('blur', () => finishEffectGesture(null, true));
window.addEventListener('pagehide', () => finishEffectGesture(null, true));

function cellPositions(index, step) {
  const units = selectionUnits(state), size = units / state.grid;
  return Array.from({ length: size }, (_, offset) => state.tracks[index].editBar * units + step * size + offset);
}
function cellNotes(index, step) {
  const track = state.tracks[index];
  return notesInBar(track, track.editBar).filter(note => Math.floor((note.time % 4) / gridInterval(state)) === step);
}
function removeNote(index, id) {
  const track = state.tracks[index];
  track.notes = track.notes.filter(note => note.id !== id);
  track.selectedNotes = track.selectedNotes.filter(value => value !== id);
}
function rebuildGrid(index) {
  const row = rows[index];
  row.row.querySelector('.steps').replaceChildren();
  row.steps = Array.from({ length: state.grid }, (_, step) => {
    const button = document.createElement('button');
    button.className = 'step'; button.dataset.step = String(step);
    button.addEventListener('click', event => {
      if (event.button !== 0) return;
      if (event.metaKey) { event.preventDefault(); openNoteMenu(index, button); return; }
      const track = state.tracks[index], positions = cellPositions(index, step);
      if (selecting) {
        setStepSelection(state, index, positions, !positions.every(position => track.selectedSteps.includes(position)));
        refreshTargets(); return;
      }
      if (event.shiftKey) { openNoteMenu(index, button); return; }
      closeNoteMenu(false);
      const notes = cellNotes(index, step);
      if (notes.length) for (const note of notes) removeNote(index, note.id);
      else if (track.notes.length < 4096) {
        const bounds = row.timeline.getBoundingClientRect();
        const note = makeNote(track, track.editBar * 4 + step * gridInterval(state));
        if (!state.snap && event.clientX) setNoteTime(state, track, note, track.editBar * 4 + (event.clientX - bounds.left) / bounds.width * 4);
        track.notes.push(note);
        if (track.selectedSteps.includes(noteStep(note, selectionUnits(state)))) track.selectedNotes.push(note.id);
      } else { notify('This track has reached its 4096-note limit.', true); return; }
      refreshEditedNotes(index);
    });
    row.row.querySelector('.steps').append(button);
    return button;
  });
}

function refreshTargets(updateSummary = true) {
  const pressed = (count, total) => count === 0 ? 'false' : count === total ? 'true' : 'mixed';
  $('#note-select').setAttribute('aria-pressed', String(selecting));
  $('#note-select').title = selecting ? 'Select notes or time regions for randomization; notes stay unchanged' : 'Select notes or time regions; existing selection is kept';
  $('#tracks').classList.toggle('selecting', selecting);
  state.tracks.forEach((track, index) => {
    refreshSteps(index);
    refreshBarSquares(index);
    rows[index].barChips.forEach((chip, bar) => {
      chip.hidden = bar >= track.bars;
      chip.disabled = bar >= track.bars;
      chip.setAttribute('aria-pressed', pressed(selectedInBar(track, bar, selectionUnits(state)), selectionUnits(state)));
      chip.classList.toggle('viewed', bar === track.editBar);
      rows[index].barSquares[bar].dataset.selected = chip.getAttribute('aria-pressed');
    });
    rows[index].mute.setAttribute('aria-pressed', String(track.muted));
    rows[index].solo.setAttribute('aria-pressed', String(track.soloed));
    rows[index].row.classList.toggle('inaudible', !isTrackAudible(state, track));
  });
  const count = selectionCount(state);
  const tracks = state.tracks.filter(track => track.selectedSteps.length).length;
  const summary = $('#selection-summary');
  if (updateSummary || !count || summary.hidden) {
    summary.hidden = !count;
    $('#target-summary').textContent = count ? `${count} selected / ${tracks} ${tracks === 1 ? 'row' : 'rows'}${selectionUnits(state) > STEPS ? ` (1/${selectionUnits(state)} positions)` : ''}` : '';
    $('#randomize').setAttribute('aria-label', count ? 'Randomize selection' : 'Randomize all active bars');
    $('#randomize').title = count ? `Randomize only ${count} selected 1/${selectionUnits(state)} positions across ${tracks} rows` : 'Randomize all active bars on all eight rows';
  }
}
function refreshSteps(index) {
  const track = state.tracks[index];
  rows[index].steps.forEach((button, step) => {
    const hits = cellNotes(index, step);
    const positions = cellPositions(index, step);
    const selected = positions.some(position => track.selectedSteps.includes(position));
    const velocity = hits.reduce((maximum, note) => Math.max(maximum, note.velocity), 0);
    if (hits.length) button.style.setProperty('--note-strength', `${35 + 65 * (velocity - 1) / 126}%`);
    else button.style.removeProperty('--note-strength');
    button.classList.toggle('active', hits.length > 0);
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selecting ? selected : hits.length > 0));
    button.setAttribute('aria-label', `${trackName(state.tracks[index])}, bar ${track.editBar + 1}, 1/${state.grid} grid position ${step + 1}, ${hits.length} notes${hits.length ? `, maximum velocity ${velocity}` : ''}, ${selected ? 'selected' : 'not selected'} for randomization`);
    button.title = `Bar ${track.editBar + 1} / step ${step + 1}.${hits.length ? ` Maximum velocity ${velocity}. Command-click, right-click, long-press or Shift+F10 to edit.` : ''} ${selecting ? 'Toggle randomization selection; notes stay unchanged.' : 'Click to toggle.'}`;
    if (hits.length) {
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', 'note-popover');
      button.setAttribute('aria-expanded', String(noteMenu?.trigger === button));
    } else for (const name of ['aria-haspopup', 'aria-controls', 'aria-expanded']) button.removeAttribute(name);
    button.classList.toggle('off-grid', hits.some(note => Math.abs(note.time / gridInterval(state) - Math.round(note.time / gridInterval(state))) > 0.0001));
  });
  renderNotes(index);
  refreshTrackSends(index);
  rows[index].sound.textContent = track.sample && track.useSample ? `Custom: ${track.sample.name}` : '';
}

function renderNotes(index) {
  const track = state.tracks[index], row = rows[index], start = track.editBar * 4, end = start + 4;
  const length = soundLengths(state, track, engine.samples.get(track.id), row.cycle || 0);
  const notes = track.notes.filter(note => note.time < track.bars * 4).map(note => ({ note, time: noteTime(track, note), duration: length(note) }))
    .filter(({ time, duration }) => time < end && (time >= start || time + duration > start)).sort((a, b) => a.time - b.time);
  const visible = new Set(notes.map(({ note }) => note.id)), lanes = [];
  for (const [id, item] of row.notes) if (!visible.has(id)) { item.root.remove(); row.notes.delete(id); }
  for (const { note, time, duration } of notes) {
    let lane = lanes.findIndex(end => end <= time);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = time + duration;
    let item = row.notes.get(note.id);
    if (!item) {
      const root = document.createElement('div'); root.className = 'note-block'; root.dataset.noteId = note.id;
      const body = document.createElement('button'); body.className = 'note-body'; body.dataset.noteId = note.id;
      body.setAttribute('aria-haspopup', 'dialog'); body.setAttribute('aria-controls', 'note-popover');
      body.addEventListener('click', event => {
        if (event.button !== 0) return;
        if (event.metaKey) { event.preventDefault(); openNoteMenu(index, body); return; }
        const currentTrack = state.tracks[index], currentNote = currentTrack.notes.find(value => value.id === note.id);
        if (!currentNote) return;
        if (selecting) { selectNote(state, index, note.id, !currentTrack.selectedNotes.includes(note.id)); refreshTargets(); return; }
        if (event.shiftKey) { openNoteMenu(index, body); return; }
        closeNoteMenu(false); removeNote(index, note.id);
        row.steps[Math.min(state.grid - 1, Math.floor((currentNote.time % 4) / gridInterval(state)))].focus({ preventScroll: true });
        refreshEditedNotes(index);
      });
      root.append(body);
      const handles = ['start', 'end'].map(edge => {
        const handle = document.createElement('span'); handle.className = `resize-handle resize-${edge}`;
        handle.dataset.edge = edge; handle.tabIndex = 0; handle.setAttribute('role', 'slider');
        root.append(handle); return handle;
      });
      item = { root, body, handles }; row.notes.set(note.id, item); row.layer.append(root);
    }
    const left = Math.max(start, time), right = Math.min(end, time + duration);
    item.root.style.left = `${(left - start) / 4 * 100}%`;
    item.root.style.width = `${(right - left) / 4 * 100}%`;
    item.root.style.top = `${lane * 28 + 6}px`;
    item.root.classList.toggle('selected', track.selectedNotes.includes(note.id));
    item.root.classList.toggle('continues-left', time < start);
    item.root.classList.toggle('continues-right', time + duration > end);
    item.body.style.setProperty('--note-strength', `${35 + 65 * (note.velocity - 1) / 126}%`);
    item.body.dataset.time = note.time;
    item.body.dataset.renderedTime = time;
    item.body.dataset.cycle = row.cycle || 0;
    item.body.dataset.duration = note.duration;
    item.body.dataset.soundDuration = duration;
    item.body.dataset.velocity = note.velocity;
    item.body.classList.toggle('soft', note.velocity < 64);
    item.body.textContent = pitchName(note.pitch);
    item.body.setAttribute('aria-pressed', String(track.selectedNotes.includes(note.id)));
    item.body.setAttribute('aria-expanded', String(noteMenu?.id === note.id));
    item.body.setAttribute('aria-label', `${trackName(state.tracks[index])}, ${pitchName(note.pitch)}, bar ${Math.floor(time / 4) + 1}, beat ${Number((time % 4 + 1).toFixed(6))}, sound ${Number(duration.toFixed(6))} beats, gate ${Number(note.duration.toFixed(6))} beats, velocity ${note.velocity}`);
    item.body.title = `${item.body.getAttribute('aria-label')}. Drag to move; drag either edge to resize. Command-click, right-click or long-press to edit.`;
    item.handles.forEach((handle, position) => {
      const edgeTime = position ? time + duration : time;
      handle.hidden = position ? edgeTime > end : edgeTime < start;
      handle.setAttribute('aria-label', `${position ? 'End' : 'Start'} of ${trackName(state.tracks[index])} ${pitchName(note.pitch)}`);
      handle.setAttribute('aria-valuemin', '0');
      handle.setAttribute('aria-valuemax', String(Math.max(track.bars * 4, edgeTime)));
      handle.setAttribute('aria-valuenow', String(edgeTime));
      handle.setAttribute('aria-valuetext', `Bar ${Math.floor(edgeTime / 4) + 1}, beat ${Number((edgeTime % 4 + 1).toFixed(6))}`);
    });
  }
  row.timeline.style.height = `${Math.max(101, lanes.length * 28 + 12)}px`;
}

const selectionSurface = $('#tracks');
function selectionTarget(element, x) {
  let button = element?.closest('.note-body, .step, .bar-chip, .bar-square');
  if (!button || !selectionSurface.contains(button) || button.disabled) return null;
  const index = Number(button.closest('.track').dataset.track);
  const track = state.tracks[index];
  if (button.classList.contains('note-body') && selectionDrag?.kind === 'step') {
    const bounds = rows[index].timeline.getBoundingClientRect();
    button = rows[index].steps[Math.max(0, Math.min(state.grid - 1, Math.floor((x - bounds.left) / bounds.width * state.grid)))];
  }
  const isBar = button.classList.contains('bar-chip') || button.classList.contains('bar-square');
  const kind = button.classList.contains('note-body') ? 'note' : button.classList.contains('step') ? 'step' : 'bar';
  const bar = isBar ? Number(button.dataset.bar) : track.editBar;
  if (isBar && bar >= track.bars) return null;
  const positions = kind === 'note' ? [button.dataset.noteId] : kind === 'step' ? cellPositions(index, Number(button.dataset.step))
    : Array.from({ length: selectionUnits(state) }, (_, step) => bar * selectionUnits(state) + step);
  return { button, index, kind, positions };
}
function paintSelection(target) {
  if (!target || target.kind !== selectionDrag.kind) return false;
  const positions = target.positions.filter(step => !selectionDrag.visited.has(`${target.index}:${step}`));
  if (!positions.length) return false;
  for (const step of positions) selectionDrag.visited.add(`${target.index}:${step}`);
  if (target.kind === 'note') for (const id of positions) selectNote(state, target.index, id, selectionDrag.selected);
  else setStepSelection(state, target.index, positions, selectionDrag.selected);
  return true;
}
function paintSelectionPath(event) {
  const drag = selectionDrag;
  const distance = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
  const samples = Math.max(1, Math.min(500, Math.ceil(distance / 8)));
  let changed = false;
  for (let sample = 1; sample <= samples; sample++) {
    const x = drag.x + (event.clientX - drag.x) * sample / samples;
    const y = drag.y + (event.clientY - drag.y) * sample / samples;
    changed = paintSelection(selectionTarget(document.elementFromPoint(x, y), x)) || changed;
  }
  drag.x = event.clientX; drag.y = event.clientY;
  if (changed) refreshTargets(false);
}
function scrollSelection() {
  if (!selectionDrag) return;
  const drag = selectionDrag;
  const scroller = $('.sequencer-scroll');
  const bounds = scroller.getBoundingClientRect();
  const speed = (position, start, end) => position < start + 28 ? -Math.min(14, (start + 28 - position) / 2)
    : position > end - 28 ? Math.min(14, (position - end + 28) / 2) : 0;
  const x = scroller.scrollLeft, y = window.scrollY;
  if (drag.x >= bounds.left - 20 && drag.x <= bounds.right + 20) window.scrollBy(0, speed(drag.y, 0, innerHeight));
  if (drag.y >= bounds.top && drag.y <= bounds.bottom) scroller.scrollLeft += speed(drag.x, bounds.left, bounds.right);
  if (x !== scroller.scrollLeft || y !== window.scrollY) {
    if (paintSelection(selectionTarget(document.elementFromPoint(drag.x, drag.y), drag.x))) refreshTargets(false);
  }
  dragFrame = requestAnimationFrame(scrollSelection);
}
function finishSelectionDrag(event) {
  if (!selectionDrag || (event?.pointerId !== undefined && event.pointerId !== selectionDrag.pointerId)) return;
  const pointerId = selectionDrag.pointerId;
  if (['touch', 'pen'].includes(selectionDrag.pointerType)) touchSelectionUntil = Date.now() + 800;
  selectionDrag = null;
  cancelAnimationFrame(dragFrame); dragFrame = null;
  document.body.classList.remove('selection-drag');
  if (selectionSurface.hasPointerCapture(pointerId)) selectionSurface.releasePointerCapture(pointerId);
  refreshTargets();
  clearTimeout(suppressClickTimer);
  suppressClickTimer = setTimeout(() => { suppressPointerClick = false; }, 0);
}
action('#tracks', 'pointerdown', event => {
  if (!selecting || selectionDrag || !event.isPrimary || event.button !== 0) return;
  const target = selectionTarget(event.target);
  if (!target) return;
  if (event.metaKey && target.kind !== 'bar') { event.preventDefault(); return; }
  event.preventDefault();
  clearTimeout(suppressClickTimer);
  suppressPointerClick = true;
  selectionDrag = { pointerId: event.pointerId, pointerType: event.pointerType, kind: target.kind, selected: !target.positions.every(step => state.tracks[target.index][target.kind === 'note' ? 'selectedNotes' : 'selectedSteps'].includes(step)), visited: new Set(), x: event.clientX, y: event.clientY };
  if (['touch', 'pen'].includes(event.pointerType)) touchSelectionUntil = Infinity;
  try { selectionSurface.setPointerCapture(event.pointerId); }
  catch (error) { finishSelectionDrag(); throw error; }
  document.body.classList.add('selection-drag');
  target.button.focus({ preventScroll: true });
  paintSelection(target);
  refreshTargets(false);
  dragFrame = requestAnimationFrame(scrollSelection);
});
action('#tracks', 'pointermove', event => {
  if (!selectionDrag || event.pointerId !== selectionDrag.pointerId) return;
  event.preventDefault();
  paintSelectionPath(event);
});
window.addEventListener('pointerup', event => {
  if (!selectionDrag || event.pointerId !== selectionDrag.pointerId) return;
  paintSelectionPath(event);
  finishSelectionDrag(event);
});
window.addEventListener('pointercancel', finishSelectionDrag);
window.addEventListener('blur', finishSelectionDrag);
selectionSurface.addEventListener('lostpointercapture', event => { if (event.target === selectionSurface) finishSelectionDrag(event); });
selectionSurface.addEventListener('click', event => {
  if (!suppressPointerClick || event.detail === 0) return;
  event.preventDefault(); event.stopPropagation();
  suppressPointerClick = false;
}, true);

let noteDragFrame = null;
function resizeSoundNote(track, note, edge, time) {
  const start = note.time, gate = note.duration, duration = noteLength(track, note), positions = [...track.selectedSteps];
  const visibleEnd = noteTime(track, note) + duration;
  const limit = Math.max(0.01, soundDuration(track, { ...note, duration: MAX_DURATION }, state.tempo, state.kit, engine.samples.get(track.id)));
  const interval = gridInterval(state), snapped = state.snap ? Math.round(time / interval) * interval : time;
  const target = edge === 'start' ? Math.max(snapped, start + duration - limit) : Math.min(snapped, start + limit);
  note.duration = Math.max(0.01, duration);
  resizeNote({ ...state, snap: false }, track, note, edge, target);
  if (edge === 'start') note.duration = Math.max(0.01, Math.min(MAX_DURATION, limit, visibleEnd - noteTime(track, note)));
  if (Math.abs(note.time - start) < 1e-9 && Math.abs(noteLength(track, note) - duration) < 1e-9) {
    note.time = start; note.duration = gate; track.selectedSteps = positions;
  }
}
function showDragReadout(ms, x, y) {
  const out = $('#drag-readout');
  out.hidden = false;
  out.textContent = `${ms === 0 ? '0' : signed(ms)} ms${ms > 0 ? ' late' : ms < 0 ? ' early' : ''}${state.snap ? ' (snapping)' : ''}`;
  out.style.left = `${x}px`; out.style.top = `${y}px`;
}
function applyNoteGesture() {
  const drag = noteGesture;
  if (!drag?.active) return;
  const track = state.tracks[drag.index], note = track.notes.find(note => note.id === drag.id);
  if (!note) { finishNoteGesture(null, true); return; }
  const delta = (drag.x - drag.startX + $('.sequencer-scroll').scrollLeft - drag.scrollLeft) / drag.width * 4;
  note.time = drag.time; note.duration = drag.duration; track.selectedSteps = [...drag.positions];
  if (drag.micro) note.micro = drag.micro; else delete note.micro;
  if (drag.edge) resizeSoundNote(track, note, drag.edge, (drag.edge === 'start' ? drag.time : drag.time + drag.soundDuration) + delta);
  else {
    const raw = drag.time + delta, interval = gridInterval(state), nearest = Math.round(raw / interval) * interval;
    const ms = Math.round((raw - nearest) * 60000 / state.tempo);
    if (!state.snap && Math.abs(ms) <= MICRO_MS) {
      // Off-grid drags within 30 ms stay on the step and become micro-timing.
      setNoteTime(state, track, note, nearest, true);
      if (ms) note.micro = ms; else delete note.micro;
    } else {
      setNoteTime(state, track, note, raw);
      if (!state.snap) delete note.micro;
    }
    showDragReadout(ms, drag.x, drag.y ?? drag.startY);
  }
  refreshEditedNotes(drag.index);
}
function scrollNoteGesture() {
  if (!noteGesture?.active) return;
  const scroller = $('.sequencer-scroll'), bounds = scroller.getBoundingClientRect(), x = noteGesture.x;
  const previous = scroller.scrollLeft;
  if (x < bounds.left + 28) scroller.scrollLeft -= Math.min(12, (bounds.left + 28 - x) / 2);
  else if (x > bounds.right - 28) scroller.scrollLeft += Math.min(12, (x - bounds.right + 28) / 2);
  if (previous !== scroller.scrollLeft) applyNoteGesture();
  noteDragFrame = requestAnimationFrame(scrollNoteGesture);
}
function finishNoteGesture(event, cancel = false) {
  const drag = noteGesture;
  if (!drag || (event?.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
  noteGesture = null; cancelAnimationFrame(noteDragFrame); noteDragFrame = null; $('#drag-readout').hidden = true;
  document.body.classList.remove('note-drag');
  if (selectionSurface.hasPointerCapture(drag.pointerId)) selectionSurface.releasePointerCapture(drag.pointerId);
  if (!drag.active) {
    if (cancel) suppressHeldClick(drag.body, Date.now() + 800);
    return;
  }
  suppressHeldClick(drag.body, Date.now() + 800);
  const track = state.tracks[drag.index], note = track.notes.find(note => note.id === drag.id);
  if (!note) return;
  if (cancel) { note.time = drag.time; note.duration = drag.duration; track.selectedSteps = drag.positions; if (drag.micro) note.micro = drag.micro; else delete note.micro; }
  else track.editBar = Math.max(0, Math.min(track.bars - 1, Math.floor((noteTime(track, note) + (drag.edge === 'end' ? noteLength(track, note) - 0.001 : 0)) / 4)));
  refreshEditedNotes(drag.index);
}
action('#tracks', 'pointerdown', event => {
  if (selecting || noteGesture || event.metaKey || event.shiftKey || !event.isPrimary || event.button !== 0) return;
  const block = event.target.closest('.note-block');
  if (!block) return;
  const index = Number(block.closest('.track').dataset.track), track = state.tracks[index], note = track.notes.find(note => note.id === block.dataset.noteId);
  const edge = event.target.closest('.resize-handle')?.dataset.edge;
  noteGesture = { index, id: note.id, micro: note.micro, body: block.querySelector('.note-body'), pointerId: event.pointerId, pointerType: event.pointerType, edge, active: Boolean(edge), startX: event.clientX, startY: event.clientY, x: event.clientX, width: rows[index].timeline.getBoundingClientRect().width, scrollLeft: $('.sequencer-scroll').scrollLeft, time: note.time, duration: note.duration, soundDuration: noteLength(track, note), positions: [...track.selectedSteps] };
  if (edge) {
    event.preventDefault(); cancelNoteHold(); closeNoteMenu(false);
    try { selectionSurface.setPointerCapture(event.pointerId); }
    catch (error) { finishNoteGesture(null, true); throw error; }
    document.body.classList.add('note-drag'); noteDragFrame = requestAnimationFrame(scrollNoteGesture);
  }
});
// iOS Safari fallback: never let the page scroll while a note gesture is in progress.
window.addEventListener('touchmove', event => { if (noteGesture && event.cancelable) event.preventDefault(); }, { passive: false });
action(window, 'pointermove', event => {
  const drag = noteGesture;
  if (!drag || drag.pointerId !== event.pointerId) return;
  const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY, touch = ['touch', 'pen'].includes(drag.pointerType);
  if (!drag.active) {
    if (Math.hypot(dx, dy) <= (touch ? 8 : 4)) return;
    drag.active = true; abortNoteHold(); cancelNoteHold(); closeNoteMenu(false);
    try { selectionSurface.setPointerCapture(event.pointerId); }
    catch (error) { finishNoteGesture(null, true); throw error; }
    document.body.classList.add('note-drag'); noteDragFrame = requestAnimationFrame(scrollNoteGesture);
  }
  event.preventDefault(); drag.x = event.clientX; drag.y = event.clientY;
  try { applyNoteGesture(); }
  catch (error) { finishNoteGesture(null, true); throw error; }
});
window.addEventListener('pointerup', event => finishNoteGesture(event));
window.addEventListener('pointercancel', event => finishNoteGesture(event, true));
window.addEventListener('blur', () => finishNoteGesture(null, true));
// lostpointercapture bubbles: touch's implicit capture on the note ends when we capture on #tracks and must not cancel the drag.
selectionSurface.addEventListener('lostpointercapture', event => { if (event.target === selectionSurface) finishNoteGesture(event, true); });
action('#tracks', 'keydown', event => {
  if (selecting) return;
  const block = event.target.closest('.note-block');
  if (!block) return;
  const index = Number(block.closest('.track').dataset.track), track = state.tracks[index], note = track.notes.find(note => note.id === block.dataset.noteId);
  const edge = event.target.closest('.resize-handle')?.dataset.edge;
  const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 }[event.key];
  if (!direction && !(edge && ['Home', 'End'].includes(event.key))) return;
  event.preventDefault();
  const delta = direction * (state.snap ? gridInterval(state) : 0.005 * state.tempo / 60);
  if (edge) resizeSoundNote(track, note, edge, event.key === 'Home' ? 0 : event.key === 'End' ? track.bars * 4 : (edge === 'start' ? note.time : note.time + noteLength(track, note)) + delta);
  else setNoteTime(state, track, note, note.time + delta);
  track.editBar = Math.min(track.bars - 1, Math.floor(noteTime(track, note) / 4));
  refreshEditedNotes(index);
});

const contextualNote = () => noteMenu && state.tracks[noteMenu.index].notes.find(note => note.id === noteMenu.id);
const pitchName = pitch => `${['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][pitch % 12]}${Math.floor(pitch / 12) - 1}`;
function closeNoteMenu(restoreFocus = true) {
  const anchor = noteMenu?.returnTarget || noteMenu?.anchor;
  noteMenu?.trigger.setAttribute('aria-expanded', 'false');
  noteMenu?.anchor.setAttribute('aria-expanded', 'false');
  noteMenu = null;
  notePopover.hidden = true;
  releasePopupSpace(notePopover);
  if (anchor) anchor.setAttribute('aria-expanded', 'false');
  if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true });
}
// soft === true: only place a popup that has not been placed since it opened, so slider edits never move it.
function positionNoteMenu(soft) {
  if (!noteMenu) return;
  positionPopup(notePopover, noteMenu.anchor, soft === true);
}
const popupSpace = document.createElement('div');
popupSpace.hidden = true;
popupSpace.setAttribute('aria-hidden', 'true');
document.body.append(popupSpace);
let dockedPopup = null;
let placingPopup = false;
function releasePopupSpace(popup) {
  delete popup.dataset.placed;
  if (dockedPopup !== popup) return;
  dockedPopup = null;
  popupSpace.hidden = true;
  popup.classList.remove('docked');
}
// Popup edits (slider drags) must never move the popup, even when they shift the anchored note.
let popupFreezeUntil = 0;
for (const id of ['#note-popover', '#track-popover']) $(id).addEventListener('input', () => { popupFreezeUntil = performance.now() + 250; }, true);
const anchorKey = el => { const r = el.getBoundingClientRect(); return [r.left, r.top].map(Math.round).join(','); };
function positionPopup(popup, target, soft = false) {
  if (placingPopup || popup.hidden || !target?.isConnected || (soft && popup.dataset.placed && (performance.now() < popupFreezeUntil || popup.dataset.placed === anchorKey(target)))) return;
  placingPopup = true;
  try {
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
    const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
    const source = popup.id === 'track-popover' ? target.closest('.track') : target.closest('.note-block') || target;
    let anchor = source.getBoundingClientRect();
    const scroller = popup === notePopover && source.closest('.sequencer-scroll');
    if (scroller) {
      const clip = scroller.getBoundingClientRect();
      const min = Math.max(left + 8, clip.left + 8), max = Math.min(left + width - 8, clip.right - 8);
      if (max > min) {
        const dx = anchor.width <= max - min ? Math.min(0, anchor.left - min) + Math.max(0, anchor.right - max)
          : anchor.right <= min ? anchor.right - max : anchor.left >= max ? anchor.left - min : 0;
        if (Math.abs(dx) > 0.5) scroller.scrollLeft += dx;
        anchor = source.getBoundingClientRect();
      }
    }
    popup.style.maxWidth = `${Math.max(0, width - 16)}px`;
    if (dockedPopup !== popup) {
      popup.style.maxHeight = `${Math.max(0, height - 16)}px`;
      const box = popup.getBoundingClientRect();
      const x = Math.max(left + 8, Math.min(anchor.left, left + width - box.width - 8));
      const y = Math.max(top + 8, Math.min(anchor.top, top + height - box.height - 8));
      const candidates = [
        [x, anchor.bottom + 8], [x, anchor.top - box.height - 8],
        [anchor.right + 8, y], [anchor.left - box.width - 8, y],
      ];
      const sourceVisible = anchor.top >= top + 8 && anchor.bottom <= top + height - 8;
      const fit = sourceVisible && candidates.find(([x, y]) => x >= left + 8 && y >= top + 8
        && x + box.width <= left + width - 8 && y + box.height <= top + height - 8);
      if (fit) {
        popup.style.left = `${fit[0]}px`;
        popup.style.top = `${fit[1]}px`;
        return;
      }
      dockedPopup = popup;
      popup.classList.add('docked');
    }
    const sourceHeight = Math.min(anchor.height, Math.max(24, height - 112));
    popup.style.maxHeight = `${Math.max(64, height - sourceHeight - 32)}px`;
    const box = popup.getBoundingClientRect(), dockTop = top + height - box.height - 8;
    popupSpace.hidden = false;
    popupSpace.style.height = `${box.height + 16}px`;
    anchor = source.getBoundingClientRect();
    const available = dockTop - top - 16;
    const delta = anchor.bottom > dockTop - 8 ? anchor.bottom - dockTop + 8
      : anchor.height <= available && anchor.top < top + 8 ? anchor.top - top - 8 : 0;
    if (Math.abs(delta) > 0.5) window.scrollBy(0, delta);
    popup.style.left = `${Math.max(left + 8, Math.min(anchor.left, left + width - box.width - 8))}px`;
    popup.style.top = `${dockTop}px`;
  } finally { placingPopup = false; popup.dataset.placed = anchorKey(target); }
}
function refreshNoteMenu() {
  if (!noteMenu) return;
  const note = contextualNote(), track = state.tracks[noteMenu.index];
  if (!note || note.time >= track.bars * 4) { closeNoteMenu(false); return; }
  const row = rows[noteMenu.index];
  if (!row.notes.has(note.id)) {
    track.editBar = Math.floor(noteTime(track, note) / 4);
    refreshSteps(noteMenu.index);
  }
  const cell = row.steps[Math.floor((note.time % 4) / gridInterval(state))];
  const anchor = row.notes.get(note.id)?.body || cell;
  if (anchor !== noteMenu.anchor) noteMenu.anchor.setAttribute('aria-expanded', 'false');
  noteMenu.anchor = anchor;
  noteMenu.returnTarget = noteMenu.trigger === cell ? cell : anchor;
  anchor.setAttribute('aria-expanded', 'true');
  noteMenu.trigger.setAttribute('aria-expanded', 'true');
  $('#note-heading').textContent = `${trackName(state.tracks[noteMenu.index])} / edit note`;
  const notes = noteMenu.ids.map(id => track.notes.find(note => note.id === id)).filter(Boolean);
  $('#context-notes-label').hidden = notes.length < 2;
  $('#context-notes').replaceChildren(...notes.map((note, index) => new Option(`${index + 1}. ${pitchName(note.pitch)} / beat ${Number((note.time % 4 + 1).toFixed(6))} / vel ${note.velocity}`, note.id)));
  $('#context-notes').value = note.id;
  const values = {
    pitch: `${pitchName(note.pitch)} / MIDI ${note.pitch}`,
    velocity: `${note.velocity} / 127`,
    duration: `${Number(noteLength(track, note).toFixed(6))} beats / ${Math.round(noteLength(track, note) * 60000 / state.tempo)} ms${noteLength(track, note) < note.duration ? ` (gate ${Number(note.duration.toFixed(6))})` : ''}`,
  };
  $('#note-duration').max = Math.max(16, track.bars * 4, Math.ceil(note.duration));
  for (const name of ['pitch', 'velocity', 'duration']) {
    $(`#note-${name}`).value = note[name];
    $(`#note-${name}`).setAttribute('aria-valuetext', values[name]);
    $(`#note-${name}-value`).textContent = values[name];
  }
  for (const effect of ['reverb', 'delay']) {
    $(`#note-${effect}-override`).hidden = note[effect] === undefined;
    $(`#note-${effect}-value`).textContent = `${note[effect]}%`;
  }
  const prob = note.prob ?? 100, micro = note.micro ?? 0;
  $('#note-prob').value = prob; $('#note-prob-value').textContent = `${prob}%`;
  $('#note-micro').value = micro; $('#note-micro-value').textContent = `${signed(micro)} ms`; $('#note-micro').setAttribute('aria-valuetext', `${signed(micro)} milliseconds`);
  $('#note-flam').checked = Boolean(note.flam);
  $('.note-effects').hidden = note.reverb === undefined && note.delay === undefined;
  const time = noteTime(track, note);
  $('#note-position').textContent = `Bar ${Math.floor(time / 4) + 1} / beat ${Number((time % 4 + 1).toFixed(6))}${Math.abs(time - note.time) > 1e-8 ? ` (stored beat ${Number((note.time % 4 + 1).toFixed(6))})` : ''}`;
  $('#note-earlier').disabled = note.time <= 0;
  $('#note-later').disabled = note.time >= track.bars * 4 - 0.001;
  positionNoteMenu(true);
}
function openNoteMenu(index, button) {
  if (noteMenu?.index === index && (noteMenu.anchor === button || noteMenu.trigger === button)) return true;
  const track = state.tracks[index];
  const preferred = button.dataset.noteId && track.notes.find(note => note.id === button.dataset.noteId);
  const notes = preferred ? track.notes.filter(note => Math.floor(note.time / gridInterval(state)) === Math.floor(preferred.time / gridInterval(state))) : cellNotes(index, Number(button.dataset.step));
  closeNoteMenu(false);
  if (!notes.length) return false;
  closeTrackMenu(false);
  noteMenu = { index, id: preferred?.id || notes[0].id, ids: notes.map(note => note.id), anchor: button, trigger: button, returnTarget: button };
  notePopover.hidden = false;
  refreshNoteMenu();
  (notes.length > 1 ? $('#context-notes') : $('#note-pitch')).focus({ preventScroll: true });
  return true;
}
function refreshEditedNotes(index, updatePlayback = true) {
  if (updatePlayback) engine.refreshPattern(new Set([state.tracks[index].id]));
  const note = noteMenu?.index === index && contextualNote(), track = state.tracks[index];
  if (note && (noteTime(track, note) >= (track.editBar + 1) * 4 || noteTime(track, note) + noteLength(track, note) <= track.editBar * 4)) track.editBar = Math.floor(noteTime(track, note) / 4);
  refreshBarSquares(index);
  refreshTargets();
  showPosition(currentTick);
  refreshNoteMenu();
}
action('#close-note', 'click', () => closeNoteMenu());
action('#context-notes', 'change', event => {
  if (!noteMenu || !noteMenu.ids.includes(event.target.value)) throw new Error('Open a note to edit it.');
  noteMenu.id = event.target.value;
  const note = contextualNote();
  state.tracks[noteMenu.index].editBar = Math.floor(noteTime(state.tracks[noteMenu.index], note) / 4);
  refreshEditedNotes(noteMenu.index, false);
});
for (const [name, min, max, integer] of [['pitch', 0, 127, true], ['velocity', 1, 127, true], ['duration', 0.01, MAX_DURATION, false]]) {
  action(`#note-${name}`, 'input', () => {
    const note = contextualNote();
    if (!note) throw new Error('Open a note to edit it.');
    note[name] = number(`#note-${name}`, min, max, integer);
    refreshEditedNotes(noteMenu.index);
  });
}
action('#note-prob', 'input', () => { const note = contextualNote(); if (!note) throw new Error('Open a note to edit it.'); const value = number('#note-prob', 0, 100, true); if (value < 100) note.prob = value; else delete note.prob; refreshEditedNotes(noteMenu.index); });
action('#note-micro', 'input', () => { const note = contextualNote(); if (!note) throw new Error('Open a note to edit it.'); const value = number('#note-micro', -MICRO_MS, MICRO_MS, true); if (value) note.micro = value; else delete note.micro; refreshEditedNotes(noteMenu.index); });
action('#note-flam', 'change', event => { const note = contextualNote(); if (!note) throw new Error('Open a note to edit it.'); if (event.target.checked) note.flam = true; else delete note.flam; refreshEditedNotes(noteMenu.index); });
action('#note-duration', 'keydown', event => {
  const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[event.key];
  if (!direction && !['Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const maximum = Number(event.target.max);
  const value = event.key === 'Home' ? 0.01 : event.key === 'End' ? maximum
    : Number(event.target.value) + direction * (event.shiftKey ? 0.1 : 0.01);
  event.target.value = Math.max(0.01, Math.min(maximum, value));
  event.target.dispatchEvent(new Event('input', { bubbles: true }));
});
for (const [selector, direction] of [['#note-earlier', -1], ['#note-later', 1]]) action(selector, 'click', () => {
  const note = contextualNote();
  if (!note) throw new Error('Open a note to move it.');
  const track = state.tracks[noteMenu.index];
  setNoteTime(state, track, note, note.time + direction * 0.005 * state.tempo / 60, false);
  track.editBar = Math.floor(noteTime(track, note) / 4);
  refreshEditedNotes(noteMenu.index);
});
for (const effect of ['reverb', 'delay']) {
  action(`#note-${effect}-inherit`, 'click', () => {
    const note = contextualNote();
    if (!note) throw new Error('Open a note to edit its effects.');
    delete note[effect];
    refreshEditedNotes(noteMenu.index);
    (note.reverb !== undefined ? $('#note-reverb-inherit') : note.delay !== undefined ? $('#note-delay-inherit') : $('#note-pitch')).focus({ preventScroll: true });
  });
}
action('#delete-note', 'click', () => {
  const note = contextualNote();
  if (!note) throw new Error('Open a note to delete it.');
  const index = noteMenu.index, track = state.tracks[index];
  removeNote(index, note.id);
  noteMenu.ids = noteMenu.ids.filter(id => id !== note.id);
  if (noteMenu.ids.length) noteMenu.id = noteMenu.ids[0];
  else {
    noteMenu.returnTarget = rows[index].steps[Math.floor((note.time % 4) / gridInterval(state))];
    closeNoteMenu();
  }
  refreshEditedNotes(index);
});

function suppressHeldClick(anchor, until) {
  clearTimeout(heldClickTimer);
  heldClick = { anchor, until };
  if (Number.isFinite(until)) heldClickTimer = setTimeout(() => { heldClick = null; }, Math.max(0, until - Date.now()));
}
function cancelNoteHold() {
  if (!noteHold) return;
  clearTimeout(noteHold.timer);
  if (noteHold.opened || noteHold.canceled) suppressHeldClick(noteHold.anchor, Date.now() + 800);
  noteHold = null;
}
function abortNoteHold() {
  if (!noteHold) return;
  clearTimeout(noteHold.timer);
  noteHold.canceled = true;
  if (noteHold.opened) closeNoteMenu(false);
}
function revealHeldNote() {
  if (!noteHold || noteHold.canceled || selecting || !noteHold.anchor.isConnected) return;
  clearTimeout(noteHold.timer);
  finishNoteGesture(null, true);
  noteHold.opened = openNoteMenu(noteHold.index, noteHold.anchor);
  if (noteHold.opened) suppressHeldClick(noteHold.anchor, Infinity);
}
const noteEventButton = target => target.closest('.note-block')?.querySelector('.note-body') || target.closest('.step');
action('#tracks', 'contextmenu', event => {
  const button = noteEventButton(event.target);
  if (!button) return;
  event.preventDefault();
  if (selectionDrag || Date.now() < touchSelectionUntil || (heldClick?.anchor === button && Date.now() < heldClick.until)) return;
  if (noteHold?.anchor === button) { revealHeldNote(); return; }
  openNoteMenu(Number(button.closest('.track').dataset.track), button);
});
action('#tracks', 'keydown', event => {
  const button = noteEventButton(event.target);
  if (!button || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
  event.preventDefault();
  openNoteMenu(Number(button.closest('.track').dataset.track), button);
});
document.addEventListener('pointerdown', event => {
  if (event.isPrimary === false) abortNoteHold();
  cancelNoteHold();
  if (event.isPrimary !== false) { heldClick = null; clearTimeout(heldClickTimer); }
  if (event.pointerType === 'mouse') touchSelectionUntil = 0;
  if (noteMenu && !notePopover.contains(event.target)) closeNoteMenu(false);
}, true);
selectionSurface.addEventListener('pointerdown', event => {
  if (selecting || !event.isPrimary || event.button !== 0 || !['touch', 'pen'].includes(event.pointerType)) return;
  const anchor = event.target.closest('.note-body, .step.active');
  if (!anchor) return;
  noteHold = { anchor, index: Number(anchor.closest('.track').dataset.track), pointerId: event.pointerId, x: event.clientX, y: event.clientY, canceled: false, opened: false };
  noteHold.timer = setTimeout(revealHeldNote, 450);
});
window.addEventListener('pointermove', event => {
  if (noteHold && event.pointerId === noteHold.pointerId && Math.hypot(event.clientX - noteHold.x, event.clientY - noteHold.y) > 8) abortNoteHold();
}, true);
window.addEventListener('pointerup', event => { if (event.pointerId === noteHold?.pointerId) cancelNoteHold(); }, true);
window.addEventListener('pointercancel', event => {
  if (event.pointerId === noteHold?.pointerId) { abortNoteHold(); cancelNoteHold(); }
}, true);
document.addEventListener('click', event => {
  if (!heldClick || Date.now() >= heldClick.until || !heldClick.anchor.contains(event.target)) return;
  event.preventDefault(); event.stopImmediatePropagation();
  heldClick = null; clearTimeout(heldClickTimer);
}, true);
document.addEventListener('focusin', event => {
  if (noteMenu && event.target !== noteMenu.anchor && !notePopover.contains(event.target)) closeNoteMenu(false);
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && noteMenu) { event.preventDefault(); closeNoteMenu(); }
});
window.addEventListener('scroll', event => {
  if (event.target instanceof Node && notePopover.contains(event.target)) return;
  abortNoteHold(); positionNoteMenu();
}, true);
window.addEventListener('resize', () => { abortNoteHold(); positionNoteMenu(); });
window.visualViewport?.addEventListener('resize', positionNoteMenu);
window.visualViewport?.addEventListener('scroll', () => { abortNoteHold(); positionNoteMenu(); });
window.addEventListener('blur', () => { abortNoteHold(); cancelNoteHold(); closeNoteMenu(false); });

function closeTrackMenu(restoreFocus = true) {
  const anchor = trackMenu;
  trackMenu = null; $('#track-popover').hidden = true;
  releasePopupSpace($('#track-popover'));
  anchor?.setAttribute('aria-expanded', 'false');
  if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true });
}
function openTrackMenu(index) {
  finishNoteGesture(null, true); cancelNoteHold(); closeNoteMenu(false); closeTrackMenu(false);
  editorIndex = index; controllerId = ''; trackMenu = rows[index].name;
  refreshEditor(); $('#track-heading').textContent = `${trackName(state.tracks[index])} / sound & MIDI`;
  resetRemoveConfirm(); refreshAutomationButton();
  $('#track-popover').hidden = false; trackMenu.setAttribute('aria-expanded', 'true');
  positionPopup($('#track-popover'), trackMenu);
  $('#track-kit').focus({ preventScroll: true });
}
action('#close-track', 'click', () => closeTrackMenu());
function resetRemoveConfirm() {
  $('#remove-confirm').hidden = true; $('#remove-track').hidden = false;
  $('#remove-track').disabled = state.tracks.length <= 1;
}
action('#remove-track', 'click', () => {
  if (state.tracks.length <= 1) throw new Error('A project needs at least one track.');
  $('#remove-prompt').textContent = `Remove ${trackName(state.tracks[editorIndex])}? Its notes and sound are deleted.`;
  $('#remove-track').hidden = true; $('#remove-confirm').hidden = false;
  $('#confirm-remove').focus({ preventScroll: true });
  positionTrackMenu();
});
action('#cancel-remove', 'click', () => { resetRemoveConfirm(); $('#remove-track').focus({ preventScroll: true }); positionTrackMenu(); });
action('#confirm-remove', 'click', () => removeTrackById(state.tracks[editorIndex].id));
document.addEventListener('pointerdown', event => {
  if (trackMenu && event.target !== trackMenu && !$('#track-popover').contains(event.target)) closeTrackMenu(false);
}, true);
document.addEventListener('focusin', event => {
  if (trackMenu && event.target !== trackMenu && !$('#track-popover').contains(event.target)) closeTrackMenu(false);
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && trackMenu) { event.preventDefault(); closeTrackMenu(); }
});
window.addEventListener('scroll', event => {
  if (trackMenu && !(event.target instanceof Node && $('#track-popover').contains(event.target))) positionTrackMenu();
}, true);
const positionTrackMenu = soft => { if (trackMenu) positionPopup($('#track-popover'), trackMenu, soft === true); };
$('.controller-editor').addEventListener('toggle', positionTrackMenu);
window.addEventListener('resize', positionTrackMenu);
window.visualViewport?.addEventListener('resize', positionTrackMenu);
window.visualViewport?.addEventListener('scroll', positionTrackMenu);
window.addEventListener('blur', () => closeTrackMenu(false));
const popupObserver = new ResizeObserver(() => { positionNoteMenu(true); positionTrackMenu(true); });
popupObserver.observe(notePopover);
popupObserver.observe($('#track-popover'));
for (const row of rows) popupObserver.observe(row.row);

function routes(select, value) {
  const options = [new Option('No live MIDI output', '')];
  options.push(...midi.outputs.map(port => new Option(port.name || 'MIDI output', port.id)));
  if (!options.some(option => option.value === value)) options.push(new Option(`Unavailable: ${value}`, value));
  select.replaceChildren(...options);
  select.value = value;
}
function refreshRoutes() {
  routes($('#midi-output'), state.midiOutput);
  $('#midi-info').textContent = midi.access
    ? `MIDI permission granted. ${midiLearn.inputs.size} input(s)${midiLearn.inputs.size ? ` (${[...midiLearn.inputs.values()].map(input => input.name).join(', ')})` : ''}, ${midi.outputs.length} connected output(s). Routing changes and Stop send note-off/panic cleanup.`
    : !isSecureContext ? 'Live MIDI requires HTTPS or localhost. File export still works.'
      : navigator.requestMIDIAccess ? 'Live MIDI is not connected. Click Connect MIDI to request browser permission; audio and exports work without it.'
        : 'This browser does not support Web MIDI (Safari does not). Use Chrome, Edge or Opera on desktop for live MIDI; MIDI file export still works.';
}
function controllerKind() {
  const bend = $('#controller-kind').value === 'bend';
  $('#controller-number').disabled = bend;
  $('#controller-value').min = bend ? -8192 : 0;
  $('#controller-value').max = bend ? 8191 : 127;
}
function refreshControllerFields() {
  const event = editedController();
  $('#apply-controller').disabled = !event;
  $('#delete-controller').disabled = !event;
  $('#controller-kind').value = event?.kind || 'cc';
  controllerKind();
  $('#controller-bar').value = event ? Math.floor(event.time / 4) + 1 : editedTrack().editBar + 1;
  $('#controller-bar').max = editedTrack().bars;
  $('#controller-time').value = event ? Number((event.time % 4 + 1).toFixed(4)) : 1;
  $('#controller-number').value = event?.number ?? 74;
  $('#controller-value').value = event?.value ?? 64;
}
const signed = value => `${value > 0 ? '+' : value < 0 ? '\u2212' : ''}${Math.abs(value)}`;
function refreshVoiceControls(track) {
  const swingMs = Math.round(state.swing * (track.swingAmt ?? 100) / 100 * 300 / state.tempo * 10) / 10;
  const values = { tune: [track.tune, `${signed(track.tune)} st`], decay: [track.decay, `${track.decay}%`], swing: [track.swingAmt, `${track.swingAmt}% (${swingMs} ms)`], offset: [track.offset, `${signed(track.offset)} ms`] };
  for (const [name, [value, text]] of Object.entries(values)) { $(`#track-${name}`).value = value; $(`#track-${name}-value`).textContent = text; $(`#track-${name}`).setAttribute('aria-valuetext', text); }
}
function refreshEditor() {
  const track = editedTrack();
  $('#track-kit').querySelector('[value="custom"]')?.remove();
  if (track.sample) $('#track-kit').add(new Option(`Uploaded: ${track.sample.name}`, 'custom'));
  $('#track-kit').value = track.sample && track.useSample ? 'custom' : track.kit;
  $('#track-channel').value = track.channel;
  refreshVoiceControls(track);
  $('#track-name').value = trackName(track); $('#track-name').placeholder = voiceOf(track).name;
  const events = track.controllers.filter(event => Math.floor(event.time / 4) === track.editBar).sort((a, b) => a.time - b.time);
  if (!events.some(event => event.id === controllerId)) controllerId = events[0]?.id || '';
  $('#controllers').replaceChildren(...events.map(event => new Option(`Beat ${(event.time % 4 + 1).toFixed(3)} / ${event.kind === 'cc' ? `CC ${event.number}` : 'Pitch bend'} / ${event.value}`, event.id)));
  $('#controllers').value = controllerId;
  refreshControllerFields();
  refreshRoutes();
}
let pendingPattern = null;
function refreshPatternBoxes() {
  document.querySelectorAll('.pattern-box').forEach((box, index) => {
    const active = index === (state.pattern ?? 0);
    box.classList.toggle('in-loop', active); box.classList.toggle('viewed', active);
    box.classList.toggle('playing', pendingPattern === index);
    box.setAttribute('aria-pressed', String(active));
    box.setAttribute('aria-label', `Pattern ${index + 1}${active ? ', editing' : ''}${pendingPattern === index ? ', switching at the end of the loop' : ''}`);
  });
}
function selectPattern(index) {
  cancelNoteHold(); closeNoteMenu(false); finishNoteGesture(null, true); finishSelectionDrag();
  if (index === (state.pattern ?? 0) || index === pendingPattern) { engine.cancelSwitch(); pendingPattern = null; refreshPatternBoxes(); return; }
  const apply = () => {
    pendingPattern = null;
    switchPattern(state, index);
    editorIndex = Math.min(editorIndex, state.tracks.length - 1); resetZoom();
    refresh();
  };
  if (engine.running) {
    pendingPattern = index;
    engine.queueSwitch(Math.max(...state.tracks.map(track => track.bars)) * 4, apply);
    refreshPatternBoxes();
  } else apply();
}
// Right-align the last pattern box with the grid's right edge (the boxes carry a 4px margin).
function alignPatterns() {
  const group = $('.pattern-switch'), lane = document.querySelector('.track > :nth-child(2), .ruler > :nth-child(2)');
  if (!group || !lane) return;
  group.style.setProperty('--pattern-shift', '0px');
  const controls = group.parentElement.getBoundingClientRect(), box = group.getBoundingClientRect();
  const wrapped = box.top > $('#note-select').getBoundingClientRect().bottom || box.bottom < $('#note-select').getBoundingClientRect().top;
  const shift = wrapped ? 0 : Math.max(0, $('#note-select').getBoundingClientRect().left - 8 - 4 - lane.getBoundingClientRect().right);
  group.style.setProperty('--pattern-shift', `${shift || 0}px`);
}
window.addEventListener('resize', alignPatterns);
document.querySelector('.sequencer-scroll')?.addEventListener('scroll', alignPatterns, { passive: true });
requestAnimationFrame(alignPatterns);
let cloneMenu = null;
function closeCloneMenu() { cloneMenu?.remove(); cloneMenu = null; }
function openCloneMenu(from) {
  closeCloneMenu();
  const anchor = document.querySelectorAll('.pattern-box')[from].getBoundingClientRect();
  const menu = document.createElement('div'); menu.className = 'pattern-clone'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Clone to');
  menu.append(Object.assign(document.createElement('span'), { textContent: 'Clone to' }));
  for (let to = 0; to < PATTERNS; to++) {
    if (to === from) continue;
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: String(to + 1) });
    button.setAttribute('aria-label', `Pattern ${to + 1}`);
    button.addEventListener('click', () => {
      closeCloneMenu(); cancelNoteHold(); closeNoteMenu(false); finishNoteGesture(null, true); finishSelectionDrag();
      if (clonePattern(state, from, to) && to === state.pattern) { engine.refreshPattern(new Set(state.tracks.map(track => track.id))); resetZoom(); }
      refresh();
    });
    menu.append(button);
  }
  document.body.append(menu); cloneMenu = menu;
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(innerWidth - box.width - 8, anchor.left + anchor.width / 2 - box.width / 2))}px`;
  menu.style.top = `${Math.max(8, anchor.top - box.height - 10)}px`;
  menu.querySelector('button')?.focus({ preventScroll: true });
}
document.addEventListener('pointerdown', event => { if (cloneMenu && !cloneMenu.contains(event.target)) closeCloneMenu(); }, true);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && cloneMenu) { event.preventDefault(); closeCloneMenu(); } });
document.querySelectorAll('.pattern-box').forEach((box, index) => {
  let timer = 0, origin = null, held = false;
  const cancel = () => { clearTimeout(timer); timer = 0; origin = null; };
  box.addEventListener('pointerdown', event => {
    if (event.button) return;
    held = false; cancel(); origin = { x: event.clientX, y: event.clientY };
    timer = setTimeout(() => { cancel(); held = true; openCloneMenu(index); }, 500);
  });
  box.addEventListener('pointermove', event => { if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8) cancel(); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(type, cancel);
  box.addEventListener('contextmenu', event => event.preventDefault());
  box.addEventListener('click', event => { if (held) { held = false; event.preventDefault(); event.stopImmediatePropagation(); return; } }, true);
  action(box, 'click', () => selectPattern(index));
});
function refresh() {
  requestAnimationFrame(alignPatterns);
  refreshPatternBoxes();
  document.documentElement.style.setProperty('--grid-steps', state.grid);
  if (zoom < 1) { zoom = Math.max(zoom, zoomMin()); applyZoom(); }
  state.tracks.forEach((track, index) => {
    if (rows[index].steps.length !== state.grid) rebuildGrid(index);
    refreshBarSquares(index);
  });
  $('#tempo').value = state.tempo;
  $('#master').value = state.master; syncSliderFills();
  $('#global-kit').value = state.kit;
  $('#style').value = state.style;
  $('#th-pattern-control').hidden = !GENRE_PATTERNS[state.style];
  refreshPatternMenu();
  for (const name of ['swing', 'humanize']) { $(`#${name}`).value = state[name]; $(`#${name}-value`).textContent = `${state[name]}%`; }
  $('#export-bars').value = state.exportBars;
  $('#lock').setAttribute('aria-pressed', String(state.locked));
  $('#lock').classList.toggle('unlocked', !state.locked);
  $('#grid').value = state.grid;
  $('#snap').checked = state.snap;
  for (const name of EFFECT_SLIDERS) { $(`#${name}`).value = state.effects[name]; $(`#${name}-value`).textContent = `${Math.round(state.effects[name] * 100)}%`; }
  mixSheet?.mix.setValues(state.effects); $('#reverbType').value = state.effects.reverbType; $('#limiter').checked = state.effects.limiter;
  engine.updateEffects();
  for (const name of ['reverbDecay', 'delayTime', 'delayFeedback']) {
    $(`#${name}`).value = state.effects[name];
    $(`#${name}-value`).textContent = name === 'delayFeedback' ? `${Math.round(state.effects[name] * 100)}%` : `${state.effects[name]} s`;
  }
  refreshTargets();
  refreshEditor();
  showPosition(currentTick);
  updateTransport();
  refreshNoteMenu();
  renderFillBar();
}

action('#play', 'click', async () => {
  if (engine.running || starting) { starting = false; engine.stop(); updateTransport(); notify('Stopped. All queued sound and MIDI notes have been cleared.'); return; }
  starting = true;
  updateTransport();
  try {
    const started = await engine.start();
    starting = false;
    updateTransport();
    const empty = !state.tracks.some(track => track.notes.some(note => note.time < track.bars * 4));
    if (started && empty) notify('No notes yet. Tap the grid to add notes, or press the dice to generate a pattern.');
    else if (started) notify('Playing. Sound edits may take up to 100 ms; MIDI controllers are sent only to connected MIDI routes.');
  } catch (error) { starting = false; engine.stop(); updateTransport(); throw error; }
});
action('#tempo', 'change', () => {
  try { engine.changeTempo(number('#tempo', 40, 240, true)); notify('Tempo changed. Loop phase is kept; sounding tails are released.'); }
  finally { $('#tempo').value = state.tempo; refreshTargets(); refreshNoteMenu(); }
});
action('#loop-bar', 'click', () => {
  const on = $('#loop-bar').getAttribute('aria-pressed') !== 'true';
  $('#loop-bar').setAttribute('aria-pressed', String(on));
  engine.setLoopMode(on);
  notify(on ? 'Loop bar on: the viewed bar repeats. Click another bar to switch at the next bar line.' : 'Loop bar off: playback continues in sequence from the viewed bar.');
});
action('#lock', 'click', () => { cancelNoteHold(); closeNoteMenu(false); setLocked(state, !state.locked); if (state.locked) engine.rewind(); refresh(); notify(state.locked ? "Lengths locked to Kick and restarted together. Hidden notes are kept." : 'Lengths unlocked.'); });
action('#global-kit', 'change', event => { state.kit = event.target.value; refresh(); notify('Global kit changed for rows set to Follow global. Per-row kits and uploaded sounds are kept.'); });
// The blank Default style would make the dice a no-op, so the dice draws a Backbeat pattern while the menu stays on Default.
function randomizePattern(style, shownStyle = style) {
  cancelNoteHold(); closeNoteMenu(false);
  const count = selectionCount(state), previousStyle = state.style;
  const tracks = new Set(state.tracks.filter(track => !count || track.selectedSteps.length).map(track => track.id));
  state.style = style;
  let notices = [];
  try { notices = randomize(state); }
  catch (error) { state.style = previousStyle; refresh(); throw error; }
  state.style = shownStyle;
  const updated = engine.refreshPattern(tracks);
  refresh();
  if (!updated) return;
  notify(count ? `${state.style}: randomized ${count} selected steps. Unselected notes are unchanged.` : `${state.style}: randomized all active bars on all eight rows.`);
  if (notices.length) notify(`${state.style}: ${notices.join(' ')} (adjusted to keep the groove in genre)`);
}
function loadPattern(id) {
  cancelNoteHold(); closeNoteMenu(false);
  const pattern = GENRE_PATTERNS[state.style].load(state, id);
  engine.changeTempo(state.tempo);
  engine.refreshPattern(new Set(state.tracks.map(track => track.id)));
  loadedPattern = { id: pattern.id, fingerprint: patternFingerprint() };
  refresh();
  return pattern;
}
action('#th-pattern', 'change', event => {
  if (event.target.value === 'custom') return;
  const pattern = loadPattern(event.target.value);
  notify(`${pattern.name}: ${pattern.bpm} BPM, swing ${pattern.swing}. Press the dice for variations built on it.`);
});
action('#style', 'change', event => {
  const genre = GENRE_PATTERNS[event.target.value];
  if (!genre) { loadedPattern = null; randomizePattern(event.target.value); return; }
  state.style = event.target.value;
  populatePatternMenu(state.style);
  const pattern = loadPattern(genre.patterns[0].id);
  notify(`${pattern.name}: ${pattern.bpm} BPM, swing ${pattern.swing}. Press the dice for variations built on it.`);
});
for (const name of ['swing', 'humanize']) action(`#${name}`, 'input', event => {
  finishNoteGesture(null, true);
  state[name] = Number(event.target.value); $(`#${name}-value`).textContent = `${state[name]}%`;
  engine.refreshPattern(new Set(state.tracks.map(track => track.id)));
  refreshTargets(); refreshNoteMenu();
});
action('#note-select', 'click', () => { cancelNoteHold(); closeNoteMenu(false); finishSelectionDrag(); selecting = !selecting;
  if (!selecting) state.tracks.forEach(track => { track.selectedSteps = []; track.selectedNotes = []; });
  refreshTargets(); });
action('#select-none', 'click', () => {
  const restoreFocus = document.activeElement === $('#select-none');
  finishSelectionDrag(); state.tracks.forEach(track => { track.selectedSteps = []; track.selectedNotes = []; }); refreshTargets();
  if (restoreFocus) $('#note-select').focus();
});
action('#randomize', 'click', () => randomizePattern(state.style === 'Default' ? 'Backbeat' : state.style, state.style));
action('#grid', 'change', event => {
  finishNoteGesture(null, true); finishSelectionDrag(); cancelNoteHold(); closeNoteMenu(false);
  setGrid(state, Number(event.target.value)); resetZoom(); refresh();
  notify(`1/${state.grid} grid. Existing timing and lengths are unchanged; Snap applies to new moves and edge edits.`);
});
action('#snap', 'change', event => { state.snap = event.target.checked; });

// View zoom: one shared zoom for every lane; the visible column width never changes, the sequencer scrolls instead.
// Zoom 1 shows the viewed bar. Below 1 the lanes become a read-only overview of all bars (down to 1/longest loop,
// where every bar fits the visible width); tapping a bar in the overview views that bar again at zoom 1.
const ZOOM_MAX = 16, LANE_GUTTER = 260.8;
const scroller = $('.sequencer-scroll');
const overviewBars = () => Math.max(1, ...state.tracks.map(track => track.bars));
const zoomMin = () => 1 / overviewBars();
function applyZoom() {
  const sequencer = $('.sequencer');
  const overview = zoom < 1;
  sequencer.classList.toggle('zoomed-out', overview);
  sequencer.style.setProperty('--zoom', String(overview ? Math.max(1, overviewBars() * zoom) : zoom));
  if (overview) renderOverview();
}
function renderOverview() {
  const total = overviewBars();
  state.tracks.forEach((track, index) => {
    const row = rows[index];
    let layer = row.timeline.querySelector('.overview');
    if (!layer) {
      layer = document.createElement('div'); layer.className = 'overview';
      layer.addEventListener('click', event => {
        const bounds = layer.getBoundingClientRect(), current = state.tracks.findIndex(item => item.id === track.id);
        const bar = Math.min(overviewBars() - 1, Math.max(0, Math.floor((event.clientX - bounds.left) / bounds.width * overviewBars())));
        if (current < 0 || bar >= state.tracks[current].bars) return;
        const wasSelecting = selecting; selecting = false;
        rows[current].barSquares[bar].click();
        selecting = wasSelecting;
        setZoom(1);
      });
      row.timeline.append(layer);
    }
    layer.replaceChildren();
    for (let bar = 0; bar < total; bar++) {
      const cell = document.createElement('div');
      cell.className = `ov-bar${bar >= track.bars ? ' off' : ''}${bar === track.editBar ? ' viewed' : ''}`;
      cell.style.left = `${bar / total * 100}%`; cell.style.width = `${100 / total}%`;
      layer.append(cell);
    }
    for (const note of track.notes) {
      const time = noteTime(track, note);
      if (time >= track.bars * 4) continue;
      const mark = document.createElement('div'); mark.className = 'ov-note';
      mark.style.left = `${time / (total * 4) * 100}%`;
      mark.style.width = `max(2px, ${Math.min(noteLength(track, note), track.bars * 4 - time) / (total * 4) * 100}%)`;
      layer.append(mark);
    }
  });
}
function setZoom(next, clientX) {
  const value = Math.min(ZOOM_MAX, Math.max(zoomMin(), next));
  if (Math.abs(value - zoom) < 0.001) return;
  const box = scroller.getBoundingClientRect(), lane = rows[0]?.timeline.getBoundingClientRect();
  const anchor = clientX === undefined ? box.left + box.width / 2 : clientX;
  const fraction = lane && lane.width ? (anchor - lane.left) / lane.width : 0;
  zoom = value;
  applyZoom();
  const fresh = rows[0]?.timeline.getBoundingClientRect();
  if (fresh && lane) scroller.scrollLeft += fresh.left + fraction * fresh.width - anchor;
  if (zoom <= 1 && $('.sequencer').style.getPropertyValue('--zoom') === '1') scroller.scrollLeft = 0;
}
function resetZoom() { zoom = 1; applyZoom(); scroller.scrollLeft = 0; }
scroller.addEventListener('wheel', event => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  setZoom(zoom * Math.exp(-event.deltaY * 0.01), event.clientX);
}, { passive: false });
let gestureBase = 1;
scroller.addEventListener('gesturestart', event => { event.preventDefault(); gestureBase = zoom; });
scroller.addEventListener('gesturechange', event => { event.preventDefault(); setZoom(gestureBase * event.scale, event.clientX); });
scroller.addEventListener('gestureend', event => event.preventDefault());
let pinch = null;
const touchSpan = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
scroller.addEventListener('touchstart', event => {
  if (event.touches.length === 2) { finishNoteGesture(null, true); finishSelectionDrag(); pinch = { span: touchSpan(event.touches), zoom }; }
}, { passive: true });
scroller.addEventListener('touchmove', event => {
  if (!pinch || event.touches.length !== 2) return;
  event.preventDefault();
  setZoom(pinch.zoom * touchSpan(event.touches) / pinch.span, (event.touches[0].clientX + event.touches[1].clientX) / 2);
}, { passive: false });
for (const type of ['touchend', 'touchcancel']) scroller.addEventListener(type, event => { if (event.touches.length < 2) pinch = null; });

// KIIN / Mix button and live link to a Mix tab
action('#open-mix', 'click', event => mixSheet?.open(event.currentTarget));
$('#open-mix').hidden = !mixSheet;
if (mixSheet) import('./shared/mixer-ui/link.js?v=980d7b2').then(({ createAppLink }) => {
  const link = createAppLink({ app: 'rhythm', getValues: () => ({ ...mixSheet.mix.values() }), apply: (key, value) => mixUi.applyControl(mixSheet.mix, key, value) });
  for (const type of ['input', 'change']) mixSheet.root.addEventListener(type, () => link.announce());
}).catch(() => {});
for (const [name, min, max] of [['reverbDecay', 0.1, 5], ['delayTime', 0.05, 1], ['delayFeedback', 0, 0.8]]) action(`#${name}`, 'input', () => {
  state.effects[name] = number(`#${name}`, min, max);
  $(`#${name}-value`).textContent = name === 'delayFeedback' ? `${Math.round(state.effects[name] * 100)}%` : `${state.effects[name]} s`;
  engine.updateEffects();
});
for (const name of EFFECT_SLIDERS) action(`#${name}`, 'input', () => {
  state.effects[name] = number(`#${name}`, 0, 1);
  $(`#${name}-value`).textContent = `${Math.round(state.effects[name] * 100)}%`;
  engine.updateEffects();
});
action('#reverbType', 'change', event => { state.effects.reverbType = event.target.value; delete state.effects.reverbPreset; engine.updateEffects(); });
action('#reverbPreset', 'change', event => { if (event.target.value) state.effects.reverbPreset = event.target.value; else delete state.effects.reverbPreset; engine.updateEffects(); });
action('#limiter', 'change', event => { state.effects.limiter = event.target.checked; engine.updateEffects(); });
const settingsMenu = $('#settings-menu'), settingsButton = $('#settings');
function setSettings(open, restoreFocus = false) {
  settingsMenu.hidden = !open; settingsButton.setAttribute('aria-expanded', String(open));
  if (!open && restoreFocus) settingsButton.focus({ preventScroll: true });
}
action('#settings', 'click', () => setSettings(settingsMenu.hidden));
document.addEventListener('pointerdown', event => { if (!settingsMenu.hidden && !event.target.closest('#settings-menu, #settings')) setSettings(false); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !settingsMenu.hidden && !document.querySelector('dialog[open]')) { setSettings(false, true); event.stopPropagation(); } }, true);
for (const id of ['#save-project', '#open-project', '#guide', '#midi-learn']) $(id).addEventListener('click', () => setSettings(false));
action('#guide', 'click', () => { closeNoteMenu(false); closeTrackMenu(false); $('#settings').focus({ preventScroll: true }); $('#guide-dialog').showModal(); });
action('#close-guide', 'click', () => $('#guide-dialog').close());
action(document, 'keydown', event => {
  if (event.key !== ' ' || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.target.isContentEditable || event.target.closest?.('input, select, textarea, button, a, summary, dialog, [role="slider"]')) return;
  event.preventDefault(); if (!event.repeat) play.click();
});
action('#track-kit', 'change', event => {
  const track = editedTrack();
  track.useSample = event.target.value === 'custom';
  if (!track.useSample) track.kit = event.target.value;
  const updated = engine.refreshPattern(new Set([track.id]));
  refreshSteps(editorIndex); refreshEditor();
  if (updated) notify(track.useSample ? `Playing uploaded sound: ${track.sample.name}.` : `Track kit changed.${track.sample ? ' Your upload is kept; choose its name under Sound to return to it.' : ''}`);
});
function changeMidiRoute(update) {
  if (!midi.flush()) { engine.stop(); updateTransport(); throw new Error('MIDI cleanup failed. The routing change was not applied; playback stopped. Check the device panic control.'); }
  update();
  if (!engine.refreshPattern(new Set(state.tracks.map(track => track.id)))) throw new Error('MIDI settings changed, but playback stopped while rebuilding the queue. Check the connected output and device panic control.');
}
action('#track-name', 'change', () => {
  const track = editedTrack(), before = trackName(track);
  renameTrack(track, $('#track-name').value);
  const name = trackName(track);
  $('#track-name').value = name;
  if (name === before) return;
  buildAllRows();
  trackMenu = rows[editorIndex].name; trackMenu.setAttribute('aria-expanded', 'true');
  $('#track-heading').textContent = `${name} / sound & MIDI`;
  refresh();
  positionTrackMenu();
  notify(`Track renamed to ${name}.`);
});
action('#track-channel', 'change', () => {
  try {
    const channel = number('#track-channel', 1, 16, true);
    changeMidiRoute(() => { editedTrack().channel = channel; });
    notify(`MIDI Out Channel set to ${channel}.${!midi.access ? ' Connect MIDI and choose the collective output for live sending; MIDI files already use this channel.' : !state.midiOutput ? ' Choose the collective output for live sending.' : ' Future MIDI uses the new channel.'}`);
  }
  finally { $('#track-channel').value = editedTrack().channel; }
});
for (const [name, field, min, max] of [['tune', 'tune', -12, 12], ['decay', 'decay', 20, 150], ['swing', 'swingAmt', 0, 100], ['offset', 'offset', -MICRO_MS, MICRO_MS]]) {
  action(`#track-${name}`, 'input', () => {
    const track = editedTrack();
    track[field] = number(`#track-${name}`, min, max, true);
    engine.refreshPattern(new Set([track.id]));
    refreshVoiceControls(track);
  });
  const resetField = () => { const track = editedTrack(); track[field] = { tune: 0, decay: 100, swingAmt: 100, offset: 0 }[field]; engine.refreshPattern(new Set([track.id])); refreshVoiceControls(track); };
  action(`#track-${name}`, 'dblclick', resetField);
  onDoubleTap($(`#track-${name}`), resetField);
}
action('#controllers', 'change', event => { controllerId = event.target.value; refreshControllerFields(); });
action('#controller-kind', 'change', () => { controllerKind(); $('#controller-value').value = $('#controller-kind').value === 'bend' ? 0 : 64; });
function controllerValues() {
  const kind = $('#controller-kind').value;
  return { kind, time: (number('#controller-bar', 1, editedTrack().bars, true) - 1) * 4 + number('#controller-time', 1, 4.999) - 1, number: kind === 'cc' ? number('#controller-number', 0, 119, true) : 0, value: number('#controller-value', kind === 'cc' ? 0 : -8192, kind === 'cc' ? 127 : 8191, true) };
}
action('#add-controller', 'click', () => {
  if (editedTrack().controllers.length >= 1024) throw new Error('This track has reached its 1024-controller limit.');
  const event = { ...controllerValues(), id: uid() };
  editedTrack().controllers.push(event); controllerId = event.id; editedTrack().editBar = Math.floor(event.time / 4);
  engine.refreshPattern(new Set([editedTrack().id])); refresh();
});
action('#apply-controller', 'click', () => { const event = editedController(); if (!event) throw new Error('Select a controller event first.'); Object.assign(event, controllerValues()); editedTrack().editBar = Math.floor(event.time / 4); engine.refreshPattern(new Set([editedTrack().id])); refresh(); });
action('#delete-controller', 'click', () => { editedTrack().controllers = editedTrack().controllers.filter(event => event.id !== controllerId); controllerId = ''; engine.refreshPattern(new Set([editedTrack().id])); refreshEditor(); });

function lockFiles(busy) {
  fileBusy = busy;
  for (const id of ['#sound-file', '#track-kit', '#open-project', '#project-file', '#save-project', '#midi-learn']) $(id).disabled = busy;
  for (const row of rows) row.name.disabled = busy;
}
function dataBytes(data) {
  const binary = atob(data.slice(data.indexOf(',') + 1));
  return Uint8Array.from(binary, char => char.charCodeAt(0)).buffer;
}
async function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(`data:${/^audio\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream'};base64,${reader.result.split(',')[1]}`);
    reader.onerror = () => reject(new Error('Could not read the selected sound file.'));
    reader.readAsDataURL(file);
  });
}
action('#sound-file', 'change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  if (fileBusy) throw new Error('Wait for the current file operation to finish.');
  const track = editedTrack();
  lockFiles(true);
  try {
    if (file.size > 5 * 1024 * 1024 || !file.size) throw new Error('Choose a non-empty sound file no larger than 5 MB.');
    notify(`Decoding ${file.name}...`);
    const buffer = await engine.decode(await file.arrayBuffer());
    const data = await fileData(file);
    track.sample = { name: file.name.slice(0, 160), data };
    track.useSample = true;
    engine.samples.set(track.id, buffer);
    refresh();
    notify(`Loaded ${file.name} (${buffer.duration.toFixed(2)} seconds). Save your project to keep the sound.`);
  } catch (error) { throw new Error(`Sound not changed: ${error.message} Try a supported WAV, MP3 or other browser-decodable audio file.`); }
  finally { lockFiles(false); event.target.value = ''; }
});
action('#save-project', 'click', () => { ensureTrackUuids(state); download(projectJSON(state), 'bloom-rhythm.json', 'application/json'); notify('Project download prepared, including uploaded sounds. Keep this file to reopen your work.'); });
action('#open-project', 'click', () => $('#project-file').click());
action('#project-file', 'change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  if (fileBusy) throw new Error('Wait for the current file operation to finish.');
  lockFiles(true);
  engine.stop(); starting = false; updateTransport();
  try {
    if (file.size > 60 * 1024 * 1024) throw new Error('Project files must be no larger than 60 MB.');
    const raw = JSON.parse(await file.text());
    const rerouted = raw?.state?.tracks?.some(track => track.output && track.output !== 'global');
    const next = validateProject(raw);
    if (!window.__keepProjectLock) setLocked(next, true); // bars are always locked; tests set the flag to exercise unlocked states
    const samples = new Map();
    notify('Opening project and decoding its custom sounds...');
    for (const track of next.tracks) if (track.sample) samples.set(track.id, await engine.decode(dataBytes(track.sample.data)));
    finishEffectGesture(null, true); finishNoteGesture(null, true); finishSelectionDrag(); cancelNoteHold(); closeNoteMenu(false); closeTrackMenu(false);
    const sameRows = rows.length === next.tracks.length && next.tracks.every((track, index) => track.id === state.tracks[index].id && trackName(track) === trackName(state.tracks[index]));
    state = next; engine.state = state; engine.samples = samples; editorIndex = 0; controllerId = '';
    if (!sameRows) buildAllRows();
    midiLearn.setBindings(state.midiBindings); midiLearn.setLearning(false); refreshMidiMapping();
    refresh();
    history.undo = []; history.redo = []; history.current = structuredClone(state); history.print = fingerprint(); refreshHistoryButtons();
    notify(`Project opened with notes, kits, groove, MIDI settings and custom sounds.${rerouted ? ' Previous per-track destinations now follow the collective MIDI output; channels are kept.' : ''} ${midi.access ? 'Previously connected MIDI access remains available; check the collective output.' : 'Connect MIDI explicitly to enable live routing.'}`);
  } catch (error) { throw new Error(`Project was not replaced: ${error.message}`); }
  finally { lockFiles(false); event.target.value = ''; }
});

action('#connect-midi', 'click', async () => {
  $('#connect-midi').disabled = true;
  try { await connectMidi(); notify('MIDI connected. Choose the collective output; each instrument name opens its MIDI Out Channel.'); }
  catch (error) { refreshRoutes(); throw new Error(`MIDI connection failed (${error.name}): ${error.message}`); }
  finally { $('#connect-midi').disabled = false; }
});
action('#midi-learn', 'click', async () => {
  if (midiLearn.learning) { midiLearn.setLearning(false); return; }
  midiLearn.setLearning(true);
  $('#midi-learn').disabled = true;
  try {
    engine.ensureContext().resume().catch(error => notify(`Audio could not be unlocked for MIDI transport: ${error.message}`, true));
    midiProblem = '';
    await connectMidi();
    notify(midiLearn.inputs.size ? 'Choose an overlay, then move a MIDI knob or press a key.' : 'MIDI permission granted, but no input is connected. Attach a MIDI controller to learn controls.', !midiLearn.inputs.size);
  } catch (error) {
    midiProblem = error.name === 'SecurityError' || error.name === 'NotAllowedError' ? 'MIDI permission was denied. Allow MIDI for this site in the browser address bar, then press Learn again.' : error.message;
    refreshRoutes();
    throw new Error(`MIDI input connection failed (${error.name}): ${error.message}`);
  }
  finally { $('#midi-learn').disabled = false; refreshMidiMapping(); }
});
action('#midi-output', 'change', event => { changeMidiRoute(() => { state.midiOutput = event.target.value; }); notify('Collective MIDI destination changed; old notes were released.'); });
const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
const canSelectAudio = Boolean(navigator.mediaDevices?.selectAudioOutput && AudioContextClass?.prototype.setSinkId);
$('#audio-output').disabled = !canSelectAudio;
$('#audio-info').textContent = canSelectAudio ? 'You can explicitly choose a browser audio output device. Other apps require a system loopback device; no direct app destination is created.'
  : 'This browser cannot choose an audio output here. It uses the system default; select a device or installed virtual loopback in your system sound settings.';
action('#audio-output', 'click', async () => {
  const device = await navigator.mediaDevices.selectAudioOutput();
  await engine.ensureContext().setSinkId(device.deviceId);
  notify(`Audio output set to ${device.label || 'the selected device'}.`);
});
action('#export-bars', 'change', () => {
  try { state.exportBars = number('#export-bars', 1, 64, true); }
  finally { $('#export-bars').value = state.exportBars; }
});
action('#export-midi', 'click', () => {
  state.exportBars = number('#export-bars', 1, 64, true);
  const target = $('#export-target').value;
  download(encodeMidi(state, state.exportBars, target), `bloom-rhythm-${target}.mid`, 'audio/midi');
  notify('MIDI download prepared with rendered timing, velocities, durations, channels, CC and pitch bend.');
});
action('#export-wav', 'click', async () => {
  state.exportBars = number('#export-bars', 1, 64, true);
  const target = $('#export-target').value;
  $('#export-wav').disabled = true;
  try {
    notify(`Rendering ${state.exportBars} bars of ${target === 'all' ? 'the mix' : target}...`);
    const buffer = await engine.render(state.exportBars, target);
    download(encodeWav(buffer), `bloom-rhythm-${target}.wav`, 'audio/wav');
    notify('Stereo WAV download prepared. Import it into an audio-capable app; the last 5 ms fade to avoid a cut-off click.');
  } finally { $('#export-wav').disabled = false; }
});

window.addEventListener('pagehide', () => {
  pageActive = false;
  finishEffectGesture(null, true);
  finishNoteGesture(null, true); closeTrackMenu(false);
  cancelNoteHold(); closeNoteMenu(false); clearTimeout(heldClickTimer); heldClick = null;
  finishSelectionDrag();
  touchSelectionUntil = 0;
  clearTimeout(suppressClickTimer);
  suppressPointerClick = false;
  starting = false;
  midi.destroy();
  midiLearn.dispose();
  clock.dispose();
  engine.destroy().catch(error => notify(`Could not release audio: ${error.message}`, true));
});
window.addEventListener('pageshow', () => { pageActive = true; midi.listen(); if (midi.access) { midiLearn.attach(midi.access); clock.attach(midi.access); } refreshMidiMapping(); updateTransport(); });
for (const name of ['tempo', 'swing', 'humanize', 'reverbDecay', 'delayTime', 'delayFeedback', ...EFFECT_SLIDERS]) {
  const element = $(`#${name}`);
  addMidiMapping(name, element, name === 'tempo' ? 'Tempo' : element.closest('label').firstChild.textContent.trim(), raw => {
    const min = Number(element.min), max = Number(element.max), step = Number(element.step) || 1;
    element.value = String(Number(Math.min(max, min + Math.round((max - min) * raw / 127 / step) * step).toFixed(5)));
    element.dispatchEvent(new Event(name === 'tempo' ? 'change' : 'input', { bubbles: true }));
  });
}
addMidiMapping('play', play, 'Play / Stop');
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && midiLearn.learning) { midiLearn.setLearning(false); $('#settings').focus({ preventScroll: true }); }
});

// ---- Live pads, recording and parameter automation ----
let recording = false;
const autoWrites = new Map();
function setRecording(on) {
  recording = on;
  const button = $('#record');
  button.setAttribute('aria-pressed', String(on));
  button.classList.toggle('armed', on);
  document.body.classList.toggle('recording', on);
  if (!on) commitHistory();
}
const isRecording = () => recording && engine.running;
function hitPad(trackId, velocity) {
  const index = state.tracks.findIndex(track => track.id === trackId);
  if (index < 0 || fileBusy) return;
  const track = state.tracks[index], level = Math.max(1, Math.min(127, Math.round(velocity)));
  engine.playPad(track, level);
  rows[index].pad.classList.add('hit');
  setTimeout(() => rows[index].pad.classList.remove('hit'), 90);
  if (isRecording()) recordHit(index, level);
}
function recordHit(index, velocity) {
  const track = state.tracks[index], loop = track.bars * 4, interval = gridInterval(state);
  let time = Math.round((engine.heardBeat % loop) / interval) * interval;
  if (time >= loop - 1e-9) time = 0;
  const existing = track.notes.find(note => Math.abs(note.time - time) < 1e-6);
  if (existing) existing.velocity = velocity;
  else track.notes.push(makeNote(track, Number(time.toFixed(6)), { velocity }));
  engine.refreshPattern(new Set([track.id]));
  renderNotes(index); refreshSteps(index);
}
function recordAutomation(track, param, value) {
  if (!isRecording()) return;
  const key = `${track.id}:${param}`, now = performance.now(), last = autoWrites.get(key);
  writeAutomation(track, param, engine.heardBeat, value, last && now - last.at < 400 ? last.beat : null);
  autoWrites.set(key, { at: now, beat: engine.heardBeat });
  refreshAutomationLines(state.tracks.indexOf(track)); refreshAutomationButton();
}
const AUTOMATION_COLORS = { volume: '#f2633a', pan: '#8a5cc7', reverb: '#139c78', delay: '#2b6fd6' };
function refreshAutomationLines(index) {
  const track = state.tracks[index], svg = rows[index]?.row.querySelector('.auto-lines');
  if (!svg) return;
  const start = track.editBar * 4, parts = [];
  for (const param of AUTOMATION_PARAMS) {
    const points = track.automation?.[param];
    if (!points?.length) continue;
    const inside = points.filter(point => point.t > start && point.t < start + 4);
    const edge = beat => `${(beat - start) / 4 * 100},${100 - trackParam(track, param, beat) * 0.9 - 5}`;
    const path = [edge(start), ...inside.map(point => `${(point.t - start) / 4 * 100},${100 - point.v * 0.9 - 5}`), edge(start + 3.9999)].join(' ');
    parts.push(`<polyline class="auto-${param}" points="${path}" fill="none" stroke="${AUTOMATION_COLORS[param]}" stroke-width="1.25" vector-effect="non-scaling-stroke"><title>${trackName(track)} ${param} (recorded)</title></polyline>`);
  }
  svg.innerHTML = parts.join('');
  svg.toggleAttribute('hidden', !parts.length);
}
function refreshAutomationButton() {
  $('#automation-row').hidden = !hasAutomation(editedTrack());
}
function liveDials(index, beat) {
  const track = state.tracks[index];
  if (beat === null) { refreshTrackSends(index); return; }
  for (const param of AUTOMATION_PARAMS) {
    if (!track.automation?.[param]?.length || (effectGesture?.index === index && effectGesture.effect === param)) continue;
    const dial = rows[index].sends.querySelector(`[data-effect="${param}"]`), value = Math.round(trackParam(track, param, beat));
    dial.style.setProperty('--amount', value);
    dial.querySelector('.dial-value').textContent = dialText(param, value);
  }
}
action('#record', 'click', () => {
  setRecording(!recording);
  notify(recording ? (engine.running ? 'Recording: pad hits and dial moves are captured.' : 'Record armed. Press Play, then play pads or move volume, pan, reverb and delay dials.') : 'Recording stopped.');
});
action('#clear-automation', 'click', () => {
  const track = editedTrack();
  clearAutomation(track);
  engine.refreshPattern(new Set([track.id]));
  refreshAutomationLines(editorIndex); refreshAutomationButton(); refreshTrackSends(editorIndex);
  notify(`Recorded parameter changes cleared for ${trackName(track)}.`);
});
const sliderFill = input => {
  const min = Number(input.min || 0), max = Number(input.max || 100);
  const percent = Math.min(100, Math.max(0, (Number(input.value) - min) / (max - min) * 100));
  input.style.setProperty('--fill', `${percent}%`);
  input.closest('label')?.style.setProperty('--amount', percent);
};
{
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    ...descriptor,
    set(next) { descriptor.set.call(this, next); if (this.type === 'range') sliderFill(this); }
  });
  document.addEventListener('input', event => { if (event.target.type === 'range') sliderFill(event.target); }, true);
  document.querySelectorAll('input[type=range]').forEach(sliderFill);
}
// Transport dials: the range input stays the real control (keyboard, MIDI-learn, undo); dragging the face vertically drives it.
for (const face of document.querySelectorAll('.dial-face')) {
  const input = face.closest('label').querySelector('input[type=range]');
  let drag = null;
  face.addEventListener('pointerdown', event => {
    if (event.button) return;
    event.preventDefault(); input.focus({ preventScroll: true }); try { face.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
    drag = { y: event.clientY, value: Number(input.value), changed: false };
  });
  face.addEventListener('pointermove', event => {
    if (!drag) return;
    const min = Number(input.min), max = Number(input.max), next = Math.round(Math.min(max, Math.max(min, drag.value + (drag.y - event.clientY) / 150 * (max - min))));
    if (next === Number(input.value)) return;
    input.value = next; drag.changed = true; input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const end = () => { if (drag?.changed) input.dispatchEvent(new Event('change', { bubbles: true })); drag = null; };
  face.addEventListener('pointerup', end); face.addEventListener('pointercancel', end);
}
function syncSliderFills() {
  for (const id of ['swing', 'humanize', 'master']) {
    const input = $(`#${id}`), min = Number(input.min), max = Number(input.max);
    input.style.setProperty('--fill', `${(Number(input.value) - min) / (max - min) * 100}%`);
  }
  $('#master-value').textContent = `${$('#master').value}%`;
}
document.addEventListener('input', event => { if (event.target.matches?.('#swing, #humanize, #master')) syncSliderFills(); }, true);
action('#master', 'input', event => {
  state.master = Number(event.target.value);
  engine.setMaster();
  event.target.title = `Master volume ${state.master}%`;
});

// ---- Undo / redo ----
// History snapshots the musical project; selections, view and device routing are not part of it.
const HISTORY_EXCLUDED = new Set(['selectedSteps', 'selectedNotes', 'editBar', 'midiBindings', 'midiOutput', 'exportBars']);
const fingerprint = () => JSON.stringify(state, (key, value) => HISTORY_EXCLUDED.has(key) ? undefined : key === 'sample' && value ? `${value.name}:${value.data.length}` : value);
const history = { undo: [], redo: [], current: structuredClone(state), print: fingerprint(), busy: false };
function refreshHistoryButtons() {
  $('#undo').disabled = !history.undo.length; $('#redo').disabled = !history.redo.length;
}
function commitHistory() {
  if (history.busy || fileBusy || isRecording() || effectGesture || noteGesture) return;
  const print = fingerprint();
  if (print === history.print) return;
  history.undo.push(history.current);
  if (history.undo.length > 100) history.undo.shift();
  history.current = structuredClone(state); history.print = print; history.redo = [];
  refreshHistoryButtons();
}
async function restoreSnapshot(snapshot) {
  const next = structuredClone(snapshot), old = new Map(state.tracks.map(track => [track.id, track]));
  next.midiOutput = state.midiOutput; next.exportBars = state.exportBars;
  const ids = next.tracks.map(track => track.id), valid = new Set(midiTargets(ids, fillLibrary(next).map(fill => fill.id)));
  next.midiBindings = state.midiBindings.filter(binding => valid.has(binding.target));
  for (const track of next.tracks) {
    const before = old.get(track.id);
    track.editBar = Math.min(before?.editBar ?? 0, track.bars - 1);
    track.selectedSteps = before ? before.selectedSteps.filter(step => step < track.bars * STEPS) : [];
    track.selectedNotes = before ? before.selectedNotes.filter(id => track.notes.some(note => note.id === id)) : [];
  }
  const samples = new Map(engine.samples);
  for (const track of next.tracks) {
    if (!track.sample) { samples.delete(track.id); continue; }
    if (old.get(track.id)?.sample?.data !== track.sample.data || !samples.has(track.id)) samples.set(track.id, await engine.decode(dataBytes(track.sample.data)));
  }
  for (const id of samples.keys()) if (!ids.includes(id)) samples.delete(id);
  finishEffectGesture(null, true); finishNoteGesture(null, true); finishSelectionDrag(); cancelNoteHold(); closeNoteMenu(false); closeTrackMenu(false);
  const sameRows = rows.length === next.tracks.length && next.tracks.every((track, index) => track.id === state.tracks[index].id && trackName(track) === trackName(state.tracks[index]));
  const touched = new Set([...old.keys(), ...ids]);
  state = next; engine.state = state; engine.samples = samples;
  editorIndex = Math.min(editorIndex, state.tracks.length - 1); controllerId = '';
  if (!sameRows) buildAllRows();
  midiLearn.setBindings(state.midiBindings);
  engine.updateAudibility(); engine.setMaster();
  engine.refreshPattern(touched);
  $('#master').value = state.master; syncSliderFills();
  refresh();
}
async function stepHistory(from, to, label) {
  if (history.busy || fileBusy) return;
  commitHistory();
  if (!history[from].length) return;
  history.busy = true;
  try {
    const snapshot = history[from].pop();
    history[to].push(history.current);
    try { await restoreSnapshot(snapshot); }
    catch (error) { history[to].pop(); history[from].push(snapshot); throw error; }
    history.current = structuredClone(state); history.print = fingerprint();
    notify(`${label}.`);
  } finally { history.busy = false; refreshHistoryButtons(); }
}
action('#undo', 'click', () => stepHistory('undo', 'redo', 'Undone'));
action('#redo', 'click', () => stepHistory('redo', 'undo', 'Redone'));
for (const type of ['pointerup', 'keyup', 'change', 'click', 'close']) document.addEventListener(type, () => setTimeout(commitHistory, 30), true);
setInterval(commitHistory, 500);
document.addEventListener('keydown', event => {
  if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return;
  if (event.target.isContentEditable || event.target.closest?.('input:not([type="range"]):not([type="checkbox"]), textarea, select')) return;
  event.preventDefault();
  $(event.shiftKey ? '#redo' : '#undo').click();
});

const ROLE_LABELS = { kick: 'Kick', snare: 'Snare', rim: 'Rim', clap: 'Clap', hat_c: 'Closed hat', hat_o: 'Open hat', shaker: 'Shaker', conga_lo: 'Conga lo', conga_hi: 'Conga hi', tom_hi: 'Tom hi', tom_mid: 'Tom mid', tom_lo: 'Tom lo', tom_floor: 'Tom floor', crash_rev: 'Reverse swell' };
const FILL_CYCLE = [0, 100, 64, 32, 120];
const findFill = id => fillLibrary(state).find(fill => fill.id === id);
const editedFill = () => findFill(fillUi.editId) || findFill('FL-01');

function renderFillBar() {
  const library = fillLibrary(state);
  const sig = JSON.stringify([library.map(fill => [fill.id, fill.name]), state.autoFill]);
  if (sig !== fillUi.sig) {
    fillUi.sig = sig;
    for (const target of [...mappingControls.keys()]) if (target.startsWith('fill:')) mappingControls.delete(target);
    const holder = $('#fill-buttons'); holder.replaceChildren();
    for (const fill of library) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'fill-button'; button.dataset.fill = fill.id;
      button.textContent = fill.builtin ? fill.id : fill.name;
      button.title = `${fill.name}: plays over the pattern from the next bar`;
      button.setAttribute('aria-label', `Fill ${fill.name}: play at the next bar`);
      button.setAttribute('aria-pressed', 'false');
      action(button, 'click', () => triggerFill(fill.id));
      holder.append(button);
      addMidiMapping(`fill:${fill.id}`, button, `Fill ${fill.name}`);
    }
    const pick = $('#auto-fill-id'); pick.replaceChildren(...library.map(fill => new Option(`${fill.builtin ? `${fill.id} ` : ''}${fill.name}`, fill.id)));
    pick.value = state.autoFill.fillId; $('#auto-fill-every').value = String(state.autoFill.every);
    refreshMidiMapping();
    fillUi.status = '';
  }
  updateFillStatus();
}
function updateFillStatus() {
  const { queued, playing } = engine.fillStatus();
  const key = [...queued, '|', ...playing].join();
  if (key === fillUi.status) return;
  fillUi.status = key;
  for (const button of document.querySelectorAll('.fill-button')) {
    const id = button.dataset.fill;
    button.classList.toggle('queued', queued.has(id)); button.classList.toggle('playing', playing.has(id));
    button.setAttribute('aria-pressed', String(queued.has(id) || playing.has(id)));
  }
}
function triggerFill(id) {
  const fill = findFill(id);
  if (!fill) throw new Error('That fill no longer exists.');
  const added = ensureFillTracks(state, fill);
  if (added.length) { buildAllRows(); refresh(); engine.updateAudibility(); }
  const missing = [...new Set(fill.hits.map(hit => hit.role))].filter(role => role === 'crash_rev' && !state.tracks.some(track => track.voice === 'rev-swell'));
  const start = engine.queueFill(structuredClone(fill));
  updateFillStatus();
  const when = engine.running ? `at bar ${start / 4 + 1}` : 'when you press Play';
  notify(`${fill.name} queued ${when}.${added.length ? ` Added ${added.join(', ')} track${added.length > 1 ? 's' : ''}.` : ''}${missing.length ? ' The reverse swell was skipped: no free track.' : ''}`);
}
action('#auto-fill-every', 'change', event => { state.autoFill.every = Number(event.target.value); engine.refreshPattern(new Set(state.tracks.map(track => track.id))); notify(state.autoFill.every ? `Auto-fill: ${findFill(state.autoFill.fillId).name} on the last bar of every ${state.autoFill.every}.` : 'Auto-fill off.'); });
action('#auto-fill-id', 'change', event => { state.autoFill.fillId = event.target.value; engine.refreshPattern(new Set(state.tracks.map(track => track.id))); });

function renderFillEditor() {
  const library = fillLibrary(state), fill = editedFill(), locked = Boolean(fill.builtin);
  fillUi.editId = fill.id;
  $('#fill-pick').replaceChildren(...library.map(item => new Option(`${item.builtin ? `${item.id} ` : ''}${item.name}`, item.id)));
  $('#fill-pick').value = fill.id;
  $('#fill-name').value = fill.name; $('#fill-name').disabled = locked;
  for (const [id, value] of [['#fill-from', fill.from], ['#fill-to', fill.to]]) {
    const select = $(id);
    if (!select.options.length) for (let step = 1; step <= 16; step++) select.add(new Option(String(step), String(step)));
    select.value = String(value); select.disabled = locked;
  }
  $('#fill-delete').disabled = locked;
  $('#fill-new').disabled = state.fills.length >= FILL_LIMITS.user; $('#fill-duplicate').disabled = state.fills.length >= FILL_LIMITS.user;
  const grid = $('#fill-grid'); grid.replaceChildren();
  for (const role of FILL_ROLES) {
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'fill-clear'; clear.textContent = 'Clear'; clear.disabled = locked;
    clear.setAttribute('aria-pressed', String(fill.clear.includes(role)));
    clear.setAttribute('aria-label', `Clear the pattern's ${ROLE_LABELS[role]} inside the fill`);
    action(clear, 'click', () => editFill(item => { item.clear = item.clear.includes(role) ? item.clear.filter(name => name !== role) : [...item.clear, role]; }));
    const name = document.createElement('span'); name.className = 'fill-role'; name.textContent = ROLE_LABELS[role];
    grid.append(name, clear);
    for (let step = 1; step <= 16; step++) {
      const hit = fill.hits.find(item => item.role === role && item.step === step);
      const cell = document.createElement('button');
      cell.type = 'button'; cell.className = 'fill-cell'; cell.dataset.role = role; cell.dataset.step = String(step);
      cell.disabled = locked || step < fill.from || step > fill.to;
      cell.dataset.vel = hit ? String(hit.vel) : '';
      cell.style.setProperty('--vel', hit ? hit.vel / 127 : 0);
      cell.setAttribute('aria-label', `${ROLE_LABELS[role]} step ${step}: ${hit ? `velocity ${hit.vel}` : 'empty'}`);
      action(cell, 'click', () => editFill(item => {
        const index = item.hits.findIndex(entry => entry.role === role && entry.step === step);
        const current = index < 0 ? 0 : item.hits[index].vel, at = FILL_CYCLE.reduce((best, level, i) => Math.abs(level - current) < Math.abs(FILL_CYCLE[best] - current) ? i : best, 0);
        const next = FILL_CYCLE[(at + 1) % FILL_CYCLE.length];
        if (index >= 0) item.hits.splice(index, 1);
        if (next) item.hits.push({ role, step, vel: next });
      }));
      grid.append(cell);
    }
  }
}
function editFill(change) {
  const fill = state.fills.find(item => item.id === fillUi.editId);
  if (!fill) throw new Error('Duplicate a built-in fill to edit it.');
  change(fill);
  fill.hits = fill.hits.filter(hit => hit.step >= fill.from && hit.step <= fill.to);
  renderFillBar(); renderFillEditor();
}
function newFill(source) {
  if (state.fills.length >= FILL_LIMITS.user) throw new Error(`A project can keep at most ${FILL_LIMITS.user} custom fills.`);
  let n = 1;
  while (findFill(`UF-${n}`)) n++;
  const fill = source ? { ...structuredClone({ ...source, builtin: undefined }), id: `UF-${n}`, name: `${source.name} copy`.slice(0, FILL_LIMITS.name) } : { id: `UF-${n}`, name: `My fill ${n}`, from: 13, to: 16, clear: [], hits: [] };
  delete fill.builtin;
  state.fills.push(fill); fillUi.editId = fill.id;
  renderFillBar(); renderFillEditor();
}
action('#edit-fills', 'click', () => { renderFillEditor(); $('#fill-dialog').showModal(); });
action('#close-fills', 'click', () => { $('#fill-dialog').close(); $('#edit-fills').focus({ preventScroll: true }); });
action('#fill-pick', 'change', event => { fillUi.editId = event.target.value; renderFillEditor(); });
action('#fill-new', 'click', () => newFill(null));
action('#fill-duplicate', 'click', () => newFill(editedFill()));
action('#fill-delete', 'click', () => {
  const fill = state.fills.find(item => item.id === fillUi.editId);
  if (!fill) throw new Error('Built-in fills cannot be deleted.');
  if (midiLearn.bindings.some(binding => binding.target === `fill:${fill.id}`)) midiLearn.unmap(`fill:${fill.id}`);
  state.fills = state.fills.filter(item => item !== fill);
  if (state.autoFill.fillId === fill.id) { state.autoFill.fillId = 'FL-01'; state.autoFill.every = 0; }
  fillUi.editId = 'FL-01'; renderFillBar(); renderFillEditor();
  notify(`${fill.name} deleted.`);
});
action('#fill-name', 'change', event => editFill(item => { const name = event.target.value.replace(/\s+/g, ' ').trim().slice(0, FILL_LIMITS.name); if (name) item.name = name; }));
action('#fill-from', 'change', event => editFill(item => { item.from = Number(event.target.value); item.to = Math.max(item.to, item.from); }));
action('#fill-to', 'change', event => editFill(item => { item.to = Number(event.target.value); item.from = Math.min(item.from, item.to); }));

refreshMidiMapping();
refresh();
loadKitSamples().then(loaded => { if (loaded) refresh(); });
$('#master').value = state.master; syncSliderFills();
refreshHistoryButtons();
unlockAudioOnFirstGesture(() => engine.ensureContext().resume().catch(() => {}));
document.documentElement.dataset.ready = '1';

// Suite hosting: the suite's transport bar owns Play/Stop and tempo; this app follows it.
{
  const host = suiteHost();
  if (host) {
    let internal = false;
    $('#play').addEventListener('click', event => { if (!internal) { event.stopImmediatePropagation(); host.toggle(); } }, true);
    const tempo = $('#tempo'); tempo.readOnly = true; tempo.style.pointerEvents = 'none';
    const style = document.createElement('style');
    style.textContent = '#mix, #open-mix, .mix-open, .mix-host { display: none !important; }';
    document.head.append(style);
    window.__kiinSuite = {
      id: 'rhythm',
      prepare: () => engine.prepare(),
      get playing() { return engine.running || starting; },
      get tempo() { return state.tempo; },
      setTempo(bpm) { if (state.tempo !== bpm) { tempo.value = bpm; tempo.dispatchEvent(new Event('change', { bubbles: true })); } },
      toggle() { internal = true; try { $('#play').click(); } finally { internal = false; } },
      tracks: () => state.tracks.map(track => ({ id: track.uuid || track.id, name: trackName(track) })),
    };
    host.register(window.__kiinSuite);
  }
}
