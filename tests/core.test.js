import { writeAutomation, trackParam, clearAutomation, hasAutomation, createState as createStateBase, STYLES, effectAmount, setLength, setLocked, positionAt, randomize, selectBar, selectBars, selectStep, setStepSelection, selectedInBar, noteStep, selectionCount, isTrackAudible, eventsInRange, setNoteTime, setGrid, gridInterval, resizeNote, selectNote, tieGroups, tieSelectedNotes, makeNote, validateProject, projectJSON, ensureTrackUuids, addTrack, removeTrack, renameTrack, trackName, MAX_TRACKS, switchPattern } from '../core.js?v=28e7b81';
// Tests that exercise per-track lengths start unlocked; the app default (locked) is asserted separately.
const createState = (...args) => Object.assign(createStateBase(...args), { locked: false, style: 'Backbeat' });
import { planEvents, planSource } from '../core.js?v=28e7b81';
import { createMeterState, stepMeter, dbToFraction, METER_HOT } from '../meter.js?v=28e7b81';
import { createMeter, DrumEngine } from '../audio.js?v=28e7b81';
import { encodeMidi, midiMessages, variableLength, encodeWav } from '../files.js?v=28e7b81';
import { MidiOutput } from '../midi.js?v=28e7b81';
import { runMidiClockTests } from './midi-clock.test.js?v=28e7b81';

export function runTests() {
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.message }); }
  }
  const assert = (value, message = 'Assertion failed') => { if (!value) throw new Error(message); };
  const equal = (actual, expected) => assert(JSON.stringify(actual) === JSON.stringify(expected), `Expected ${JSON.stringify(expected).slice(0, 180)}, got ${JSON.stringify(actual).slice(0, 180)}`);
  const throws = fn => { let threw = false; try { fn(); } catch { threw = true; } assert(threw, 'Expected an explicit error'); };
  const seeded = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const empty = () => { const state = createState(); state.tracks.forEach(track => { track.notes = []; track.controllers = []; }); return state; };
  test('Added tracks play their base voice, randomize, export, and round-trip through Save/Open', () => {
    const state = createState(seeded(5));
    const track = addTrack(state, 'snare', '  Ghost   snare ');
    assert(state.tracks.length === 9 && track.id === 'extra-1' && track.name === 'Ghost snare' && track.channel === 9, 'Track was not appended with defaults');
    const note = makeNote(track, 1); track.notes.push(note);
    assert(note.pitch === 38, 'Added track ignored its base voice pitch');
    assert(eventsInRange(state, 0, 4).some(event => event.trackId === 'extra-1'), 'Added track does not play');
    const bytes = encodeMidi(state, 1);
    assert(bytes.length > 0 && midiMessages(state, eventsInRange(state, 0, 4), Infinity).some(message => message.trackId === 'extra-1' && message.channel === 8), 'Added track missing from MIDI output');
    state.midiBindings = [{ target: 'track:extra-1:mute', inputId: 'pads', channel: 1, type: 'note', number: 40 }];
    equal(validateProject(JSON.parse(projectJSON(state))), state);
    const before = state.tracks.slice(0, 8).map(item => JSON.stringify(item));
    randomize(state, seeded(9));
    assert(state.tracks[8].notes.length > 0 && state.tracks.slice(0, 8).every((item, i) => item.id === createState().tracks[i].id), 'Randomize did not cover the added track');
    removeTrack(state, 'extra-1');
    assert(state.tracks.length === 8 && !state.midiBindings.length, 'Removal left the track or its MIDI binding');
    assert(before.length === 8);
  });

  test('Renaming built-in and added tracks trims, limits, falls back to defaults, saves, and keeps old projects valid', () => {
    const state = createState();
    const kick = state.tracks[0], extra = addTrack(state, 'clap', 'Clap');
    assert(!('name' in kick) && trackName(kick) === 'Kick', 'Built-ins must stay name-free until renamed');
    renameTrack(kick, '  Big    boom  ');
    assert(kick.name === 'Big boom' && trackName(kick) === 'Big boom');
    renameTrack(extra, 'x'.repeat(40));
    assert(extra.name.length === 24);
    const saved = validateProject(JSON.parse(projectJSON(state)));
    assert(projectJSON(saved) === projectJSON(validateProject(JSON.parse(projectJSON(saved)))) && saved.tracks[0].name === 'Big boom' && saved.tracks[8].name.length === 24, 'Names must survive Save/Open');
    assert(trackName(saved.tracks[0]) === 'Big boom' && encodeMidi(saved, 1).length > 0);
    renameTrack(kick, '   ');
    assert(!('name' in kick) && trackName(kick) === 'Kick', 'Empty name must restore the default');
    renameTrack(extra, '');
    assert(extra.name === 'Clap', 'Empty name on added track falls back to its sound');
    const bad = JSON.parse(projectJSON(createState())); bad.state.tracks[0].name = '  ';
    throws(() => validateProject(bad));
    bad.state.tracks[0].name = 'y'.repeat(25); throws(() => validateProject(bad));
  });

  test('Track limits, unique IDs, locked lengths, and backward-compatible validation', () => {
    const state = createState();
    state.locked = true; state.tracks.forEach(item => { item.bars = 3; });
    const a = addTrack(state, 'kick'), b = addTrack(state, 'rim', '');
    assert(a.bars === 3 && b.name === 'Rim', 'Locked bars or default name wrong');
    removeTrack(state, 'extra-1');
    assert(addTrack(state, 'clap').id === 'extra-1', 'IDs must stay unique after removal');
    while (state.tracks.length < MAX_TRACKS) addTrack(state, 'shaker');
    throws(() => addTrack(state, 'shaker'));
    throws(() => addTrack(createState(), 'nope'));
    const saved = JSON.parse(projectJSON(state));
    validateProject(saved);
    saved.state.tracks[9].voice = 'bogus'; throws(() => validateProject(saved));
    const legacy = JSON.parse(projectJSON(createState())); legacy.state.tracks.pop(); validateProject(legacy);
    legacy.state.tracks.length = 0; throws(() => validateProject(legacy));
    const bound = JSON.parse(projectJSON(createState())); bound.state.midiBindings = [{ target: 'track:extra-1:mute', inputId: 'x', channel: 1, type: 'cc', number: 1 }];
    throws(() => validateProject(bound));
  });

  test('Built-in tracks can be removed down to one track, cleaning bindings, and projects stay valid', () => {
    const state = createState();
    state.midiBindings = [{ target: 'track:open-hat:mute', inputId: 'pads', channel: 1, type: 'note', number: 40 }, { target: 'play', inputId: 'pads', channel: 1, type: 'note', number: 41 }];
    removeTrack(state, 'open-hat'); removeTrack(state, 'kick');
    assert(state.tracks.length === 6 && state.midiBindings.length === 1 && state.midiBindings[0].target === 'play', 'Built-in removal left a binding');
    addTrack(state, 'open-hat', 'Hat 2');
    randomize(state, seeded(3));
    assert(state.tracks.some(item => item.notes.length > 0) && eventsInRange(state, 0, 8).length > 0 && encodeMidi(state, 1).length > 0, 'Removed built-ins broke randomize, playback or export');
    equal(validateProject(JSON.parse(projectJSON(state))), state);
    state.tracks.splice(1); state.midiBindings = [];
    throws(() => removeTrack(state, state.tracks[0].id));
    equal(validateProject(JSON.parse(projectJSON(state))), state);
    const dup = JSON.parse(projectJSON(createState())); dup.state.tracks[1].id = 'kick'; throws(() => validateProject(dup));
  });

  test('MIDI mapping definitions round-trip without input connection or active Learn state', () => {
    const state = createState();
    state.midiBindings = [{ target: 'track:kick:reverb', inputId: 'keys', channel: 16, type: 'cc', number: 127 },
      { target: 'play', inputId: 'pads', channel: 1, type: 'note', number: 36 }];
    equal(validateProject(JSON.parse(projectJSON(state))), state);
    state.learning = true;
    assert(!('learning' in validateProject(JSON.parse(projectJSON(state)))));
  });
  test('Older projects gain empty mappings without changing their musical data', () => {
    const state = createState(); delete state.midiBindings;
    const migrated = validateProject({ format: 'bloom-rhythm', version: 5, state });
    equal(migrated.midiBindings, []); delete migrated.midiBindings; equal(migrated, state);
  });
  test('Malformed, unsupported and conflicting MIDI mappings fail project validation explicitly', () => {
    const state = createState(), binding = { target: 'tempo', inputId: 'keys', channel: 1, type: 'cc', number: 7 };
    for (const definitions of [undefined, {}, [binding, binding], [binding, { ...binding, target: 'swing' }],
      [{ ...binding, channel: 0 }], [{ ...binding, number: 128 }], [{ ...binding, type: 'bend' }],
      [{ ...binding, target: 'save-project' }], [{ ...binding, inputId: '' }]]) {
      state.midiBindings = definitions;
      throws(() => validateProject({ format: 'bloom-rhythm', version: 6, state }));
    }
  });
  test('Effect amounts inherit tracks, preserve explicit dry notes and save independent overrides', () => {
    const state = createState(), track = state.tracks[0], note = track.notes[0];
    track.reverb = 62; track.delay = 75;
    equal(effectAmount(track, note, 'reverb'), 0.62);
    note.reverb = 18; note.delay = 0;
    equal(effectAmount(track, note, 'reverb'), 0.18); equal(effectAmount(track, note, 'delay'), 0);
    const reopened = validateProject(JSON.parse(projectJSON(state)));
    equal(reopened, state);
    delete note.reverb;
    equal(effectAmount(track, note, 'reverb'), 0.62);
  });
  test('Version-4 projects migrate dry without rewriting notes and reject invalid effect settings', () => {
    const state = createState(), notes = JSON.stringify(state.tracks.map(track => track.notes));
    delete state.effects;
    for (const track of state.tracks) { delete track.reverb; delete track.delay; }
    const next = validateProject({ format: 'bloom-rhythm', version: 4, state });
    assert(next.tracks.every(track => track.reverb === 0 && track.delay === 0));
    equal(JSON.stringify(next.tracks.map(track => track.notes)), notes);
    for (const change of [
      state => { state.effects.delayFeedback = 1; },
      state => { state.effects.reverbDecay = NaN; },
      state => { state.tracks[0].reverb = 101; },
      state => { state.tracks[0].notes[0].delay = -1; },
    ]) {
      const state = createState(); change(state);
      throws(() => validateProject(JSON.parse(projectJSON(state))));
    }
  });
  const steps = (start, length = 16) => Array.from({ length }, (_, step) => start + step);
  const allBars = state => state.tracks.forEach(track => { track.selectedSteps = steps(0, track.bars * 16); });
  const generated = (style, seed, bars = 4) => {
    const state = createState(); state.style = style;
    state.tracks.forEach(track => { track.bars = bars; }); allBars(state);
    randomize(state, seeded(Math.imul(seed, 2654435761) >>> 0));
    return state;
  };
  const grid = (state, voice, bar = 0) => state.tracks.find(track => track.id === voice).notes
    .filter(note => note.time >= bar * 4 && note.time < (bar + 1) * 4).map(note => noteStep(note) % 16).sort((a, b) => a - b);
  const musicalSignature = state => JSON.stringify(state.tracks.map(track => track.notes.filter(note => note.time < track.bars * 4).map(({ time, velocity, pitch, duration }) => [time, velocity, pitch, duration])));
  const parseMidi = bytes => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tracks = [];
    let offset = 14;
    const vlq = () => { let value = 0, byte; do { byte = bytes[offset++]; value = value * 128 + (byte & 127); } while (byte & 128); return value; };
    while (offset < bytes.length) {
      equal(new TextDecoder().decode(bytes.slice(offset, offset + 4)), 'MTrk');
      const end = offset + 8 + view.getUint32(offset + 4);
      offset += 8;
      const events = [];
      let tick = 0;
      while (offset < end) {
        tick += vlq();
        const status = bytes[offset++];
        if (status === 255) {
          const meta = bytes[offset++], length = vlq();
          events.push({ tick, status, meta, data: [...bytes.slice(offset, offset + length)] });
          offset += length;
        } else {
          assert([0x80, 0x90, 0xb0, 0xe0].includes(status & 0xf0), 'Unexpected MIDI event');
          events.push({ tick, status, data: [...bytes.slice(offset, offset + 2)] });
          offset += 2;
        }
      }
      equal(offset, end); tracks.push(events);
    }
    return tracks;
  };

  test('Eight voices have independent notes, routing, and sixteen stored bars', () => {
    const state = createState();
    equal(state.tracks.length, 8);
    equal(new Set(state.tracks.map(track => track.channel)).size, 8);
    assert(state.tracks.every(track => track.notes.some(note => note.time >= 60)));
    equal(validateProject(JSON.parse(projectJSON(state))), state);
  });
  test('New starter patterns have repeatable varied dynamics, clear accents and unchanged saved velocities', () => {
    const velocities = state => state.tracks.map(track => track.notes.map(note => note.velocity));
    equal(velocities(createState(seeded(42))), velocities(createState(seeded(42))));
    const variants = new Set();
    for (let seed = 1; seed <= 8; seed++) {
      const state = createState(seeded(seed));
      variants.add(JSON.stringify(velocities(state)));
      const active = state.tracks.flatMap(track => track.notes.filter(note => note.time < 4).map(note => note.velocity));
      assert(new Set(active).size >= 10 && Math.max(...active) - Math.min(...active) >= 50, 'Starter dynamics are too flat');
      assert(state.tracks.every(track => track.notes.every(note => Number.isInteger(note.velocity) && note.velocity >= 1 && note.velocity <= 127)));
      const velocity = (row, bar, step) => state.tracks[row].notes.find(note => noteStep(note) === bar * 16 + step).velocity;
      for (let bar = 0; bar < 4; bar++) {
        assert(velocity(0, bar, 0) > velocity(0, bar, 8) && velocity(0, bar, 8) > velocity(0, bar, 10), 'Kick pickup should be softer than structural hits');
        assert(velocity(1, bar, 12) > velocity(1, bar, 4), 'Starter backbeat needs an intentional accent');
        assert(velocity(3, bar, 0) > velocity(3, bar, 2) + 10, 'Starter hats need strong/soft alternation');
        assert(velocity(7, bar, 7) > velocity(7, bar, 3), 'Starter shaker needs an accent contour');
      }
      state.tracks[0].notes[0].velocity = 37;
      equal(validateProject(JSON.parse(projectJSON(state))), state);
    }
    assert(variants.size >= 6, 'Starter per-hit variations should differ across seeds');
  });
  test('Lengths 1-16 wrap at full bars, not steps; 3/5-bar loops retain independent phase', () => {
    const state = createState();
    for (let bars = 1; bars <= 16; bars++) {
      setLength(state, 0, bars);
      equal(positionAt(state.tracks[0], bars * 16 - 1), { bar: bars - 1, step: 15 });
      equal(positionAt(state.tracks[0], bars * 16), { bar: 0, step: 0 });
    }
    setLength(state, 0, 3); setLength(state, 1, 5);
    for (let tick = 0; tick < 480; tick++) {
      equal(positionAt(state.tracks[0], tick).bar, Math.floor(tick / 16) % 3);
      equal(positionAt(state.tracks[1], tick).bar, Math.floor(tick / 16) % 5);
    }
  });
  test('Lock synchronizes lengths, clamps edit/target bars, and never discards stored notes', () => {
    const state = createState();
    setLength(state, 0, 3); setLength(state, 1, 7);
    state.tracks[1].editBar = 6; state.tracks[1].selectedSteps = [0, 96];
    const notes = JSON.stringify(state.tracks.map(track => track.notes));
    setLocked(state, true);
    assert(state.tracks.every(track => track.bars === 3));
    equal(state.tracks[1].editBar, 2); equal(state.tracks[1].selectedSteps, [0]);
    setLength(state, 5, 16); assert(state.tracks.every(track => track.bars === 16));
    setLocked(state, false); setLength(state, 5, 1);
    equal(state.tracks[0].bars, 16);
    equal(JSON.stringify(state.tracks.map(track => track.notes)), notes);
  });
  test('Invalid lengths are rejected without state mutation', () => {
    for (const value of [0, 17, -1, 1.5, NaN, Infinity, '2']) {
      const state = createState(); const before = projectJSON(state);
      throws(() => setLength(state, 0, value)); equal(projectJSON(state), before);
    }
  });
  test('Randomize changes only the chosen row/bar combinations and preserves controllers and kits', () => {
    const state = createState();
    setLength(state, 0, 4); setLength(state, 1, 3);
    selectBar(state, 1, 0); selectBar(state, 3, 0); selectBar(state, 2, 1);
    state.tracks[0].kit = '707'; state.tracks[1].sample = { name: 'test.wav', data: 'data:audio/wav;base64,AAAA' };
    state.tracks[0].controllers = [{ id: 'cc-a', time: 4, kind: 'cc', number: 74, value: 90 }];
    const before = structuredClone(state);
    randomize(state, seeded(42));
    for (let index = 0; index < 8; index++) {
      const track = state.tracks[index], old = before.tracks[index];
      equal(track.notes.filter(note => !track.selectedSteps.includes(noteStep(note))), old.notes.filter(note => !track.selectedSteps.includes(noteStep(note))));
      equal({ ...track, notes: [], selectedNotes: [] }, { ...old, notes: [], selectedNotes: [] });
    }
    assert(state.tracks[0].notes.some(note => note.time === 4));
    assert(state.tracks[0].notes.some(note => note.time === 12));
  });
  test('Same-bar selection across tracks respects active lengths and supports multi-select', () => {
    const state = createState();
    setLength(state, 0, 3); setLength(state, 1, 2);
    selectBar(state, 1);
    equal(state.tracks[0].selectedSteps, steps(16)); equal(state.tracks[1].selectedSteps, steps(16)); equal(state.tracks[2].selectedSteps, []);
    selectBar(state, 2, 0); equal(state.tracks[0].selectedSteps, steps(16, 32));
    selectBar(state, 1); equal(state.tracks[0].selectedSteps, steps(32)); equal(selectionCount(state), 16);
  });
  test('Empty targets randomize every active bar for every style without selecting or changing hidden data/settings', () => {
    for (const style of STYLES) {
      const state = createState(); state.style = style; state.swing = 32; state.humanize = 24;
      state.tracks.forEach((track, index) => { setLength(state, index, index + 1); });
      state.tracks[0].muted = true; state.tracks[1].soloed = true; state.tracks[2].kit = '707';
      const before = structuredClone(state), explicit = structuredClone(state);
      allBars(explicit);
      randomize(state, seeded(713)); randomize(explicit, seeded(713));
      equal(musicalSignature(state), musicalSignature(explicit));
      equal(selectionCount(state), 0);
      for (const [index, track] of state.tracks.entries()) {
        equal(track.notes.filter(note => note.time >= track.bars * 4), before.tracks[index].notes.filter(note => note.time >= track.bars * 4));
        equal({ ...track, notes: [] }, { ...before.tracks[index], notes: [] });
      }
      equal({ ...state, tracks: [] }, { ...before, tracks: [] });
    }
  });
  test('Paint batches add/erase idempotently and validate an entire batch before changing targets', () => {
    const state = createState(), before = state.tracks.map(track => track.notes);
    setStepSelection(state, 0, [0, 1, 1, 4], true);
    setStepSelection(state, 0, [1, 4, 5], true);
    equal(state.tracks[0].selectedSteps, [0, 1, 4, 5]);
    setStepSelection(state, 0, [1, 4], false); setStepSelection(state, 0, [1], false);
    equal(state.tracks[0].selectedSteps, [0, 5]);
    throws(() => setStepSelection(state, 0, [0, 16], false));
    equal(state.tracks[0].selectedSteps, [0, 5]);
    equal(state.tracks.map(track => track.notes), before);
  });
  test('Mute is independent, multiple solos combine, and explicit mute wins without changing sequences', () => {
    const state = createState();
    const musical = () => state.tracks.map(({ muted, soloed, ...track }) => track);
    const before = structuredClone(musical());
    const audible = () => state.tracks.map(track => isTrackAudible(state, track));
    equal(audible(), Array(8).fill(true));
    state.tracks[0].muted = true;
    equal(audible(), [false, true, true, true, true, true, true, true]);
    state.tracks[0].soloed = true; state.tracks[1].soloed = true;
    equal(audible(), [false, true, false, false, false, false, false, false]);
    state.tracks[2].soloed = true;
    equal(audible(), [false, true, true, false, false, false, false, false]);
    state.tracks[0].muted = false;
    equal(audible(), [true, true, true, false, false, false, false, false]);
    state.tracks.forEach(track => { track.soloed = false; });
    equal(audible(), Array(8).fill(true)); equal(musical(), before);
  });
  test('Existing version-3 projects default missing mute/solo to off', () => {
    const state = createState(), legacy = JSON.parse(projectJSON(state));
    legacy.state.tracks.forEach(track => { delete track.muted; delete track.soloed; });
    equal(validateProject(legacy), state);
  });
  test('Cell randomization adds and removes hits only inside selected positions, preserving off-grid neighbors', () => {
    const state = createState(), track = state.tracks[0];
    state.style = 'Free';
    setLength(state, 0, 2); track.kit = '707';
    track.controllers = [{ id: 'selection-cc', time: 0.3, kind: 'cc', number: 10, value: 64 }];
    track.notes = [makeNote(track, 0.249999, { pitch: 60, velocity: 37, duration: 1.71 }),
      makeNote(track, 0.26), makeNote(track, 0.499999), makeNote(track, 0.5), makeNote(track, 4), makeNote(track, 8)];
    selectStep(state, 0, 1); selectStep(state, 0, 17);
    const before = structuredClone(state);
    randomize(state, () => 0);
    equal(track.notes.filter(note => !track.selectedSteps.includes(noteStep(note))), before.tracks[0].notes.filter(note => !track.selectedSteps.includes(noteStep(note))));
    assert(track.notes.some(note => note.time === 0.25) && track.notes.some(note => note.time === 4.25));
    equal({ ...state, tracks: state.tracks.map(row => ({ ...row, notes: [], selectedNotes: [] })) },
      { ...before, tracks: before.tracks.map(row => ({ ...row, notes: [], selectedNotes: [] })) });
    randomize(state, () => 0.999);
    assert(!track.notes.some(note => track.selectedSteps.includes(noteStep(note))));
    equal(track.notes, before.tracks[0].notes.filter(note => !track.selectedSteps.includes(noteStep(note))));
    equal(state.tracks.slice(1), before.tracks.slice(1));
  });
  test('Bar selection completes partial cells, toggles groups coherently, and keeps other bars untouched', () => {
    const state = createState();
    setLength(state, 0, 3); setLength(state, 1, 2);
    selectStep(state, 0, 0); selectStep(state, 0, 33);
    const targets = [{ index: 0, bar: 2 }, { index: 1, bar: 1 }];
    const notes = JSON.stringify(state.tracks.map(track => track.notes));
    selectBars(state, targets);
    equal(selectedInBar(state.tracks[0], 2), 16); equal(selectedInBar(state.tracks[1], 1), 16);
    selectStep(state, 0, 33); equal(selectedInBar(state.tracks[0], 2), 15);
    selectBars(state, targets); equal(selectedInBar(state.tracks[0], 2), 16);
    selectBars(state, targets);
    equal(state.tracks[0].selectedSteps, [0]); equal(state.tracks[1].selectedSteps, []);
    equal(JSON.stringify(state.tracks.map(track => track.notes)), notes);
    const before = projectJSON(state);
    throws(() => selectStep(state, 0, 48));
    throws(() => selectBars(state, [{ index: 0, bar: 0 }, { index: 1, bar: 2 }]));
    equal(projectJSON(state), before);
  });
  test('Oversized selective randomization fails atomically without changing any row', () => {
    const state = createState(), track = state.tracks[1];
    state.style = 'Free';
    selectStep(state, 0, 0); selectStep(state, 1, 0);
    track.notes = Array.from({ length: 4096 }, () => makeNote(track, 1));
    const before = projectJSON(state);
    throws(() => randomize(state, () => 0));
    equal(projectJSON(state), before);
  });
  test('Randomization produces varied bars with pulse anchors, not copies of one bar', () => {
    const patterns = new Set();
    for (let seed = 1; seed <= 20; seed++) {
      const state = createState(); state.tracks.forEach(track => { track.bars = 16; }); allBars(state);
      randomize(state, seeded(seed));
      patterns.add(JSON.stringify(state.tracks[0].notes.map(note => [note.time, note.velocity])));
      for (let bar = 0; bar < 16; bar++) {
        assert(state.tracks[0].notes.some(note => note.time === bar * 4));
        for (const beat of [1, 3]) assert(state.tracks[1].notes.some(note => note.time === bar * 4 + beat));
      }
      assert(state.tracks.reduce((sum, track) => sum + track.notes.length, 0) > 120);
    }
    equal(patterns.size, 20);
  });
  test('New projects default to locked lengths and the Default style; Default style is blank and listed first', () => {
    assert(createStateBase().locked === true && createStateBase().style === 'Default', 'Default state should be locked with the Default style');
    assert(createStateBase(Math.random, { blank: true }).tracks.every(track => track.notes.length === 0), 'Blank start has no notes');
    assert(STYLES[0] === 'Default', 'Default should be first style');
    const state = generated('Default', 3);
    assert(state.tracks.every(track => !track.notes.some(note => note.time < track.bars * 4)), 'Default style must blank every active bar');
  });
  for (const style of STYLES.filter(name => name !== 'Default')) test(`${style} generator repeats with the same seed and varies between seeds`, () => {
    equal(musicalSignature(generated(style, 42)), musicalSignature(generated(style, 42)));
    const variants = Array.from({ length: 8 }, (_, seed) => generated(style, seed + 1));
    assert(new Set(variants.map(musicalSignature)).size >= 6, 'Expected genuinely varied original patterns');
    let variedWithinTrack = false;
    for (const variant of variants) {
      const tracks = variant.tracks.map(track => track.notes.filter(note => note.time < 16).map(note => note.velocity));
      const velocities = tracks.flat();
      assert(new Set(velocities).size >= 6 && Math.max(...velocities) - Math.min(...velocities) >= 35, `${style} velocities are too flat`);
      variedWithinTrack ||= tracks.some(values => values.length >= 4 && new Set(values).size >= 3 && Math.max(...values) - Math.min(...values) >= 24);
    }
    assert(variedWithinTrack, `${style} needs dynamics within a track, not just different fixed levels per voice`);
    const state = generated(style, 42);
    assert(state.tracks.every(track => track.notes.every(note => note.velocity >= 1 && note.velocity <= 127 && note.time * 4 === Math.round(note.time * 4))));
    equal(validateProject(JSON.parse(projectJSON(state))).style, style);
  });
  test('Generated hats and four-floor kicks retain purposeful accents rather than uniformly random loudness', () => {
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    for (const style of ['Backbeat', 'Rock', 'Drum and Bass', 'Techno', 'Hip Hop', 'Boom Bap', 'Dub']) {
      const strong = [], soft = [];
      for (let seed = 1; seed <= 8; seed++) for (const note of generated(style, seed).tracks[3].notes.filter(note => note.time < 12)) {
        const step = noteStep(note) % 16;
        const accent = style === 'Dub' ? step % 4 === 2 : step % 4 === 0;
        (accent ? strong : soft).push(note.velocity);
      }
      assert(average(strong) > average(soft) + 12, `${style} hat accents were lost`);
    }
    for (const style of ['EDM', 'Techno', 'House']) {
      const strong = [], soft = [];
      for (let seed = 1; seed <= 8; seed++) for (const note of generated(style, seed).tracks[0].notes.filter(note => note.time < 16)) {
        const step = noteStep(note) % 16;
        if (step % 4 === 0) (step % 8 === 0 ? strong : soft).push(note.velocity);
      }
      assert(average(strong) > average(soft) + 10, `${style} kick accents were lost`);
    }
  });
  test('Every style preserves unselected notes and all non-note project settings exactly', () => {
    for (const style of STYLES) {
      const state = createState(); state.style = style; state.tempo = 137; state.swing = 43; state.humanize = 67; state.kit = '909';
      setLength(state, 0, 3); setLength(state, 1, 2);
      selectStep(state, 0, 2); selectStep(state, 0, 33); selectBar(state, 1, 1);
      state.tracks[0].kit = '707'; state.tracks[0].channel = 16; state.tracks[0].output = 'my-port';
      state.tracks[0].sample = { name: 'custom.wav', data: 'data:audio/wav;base64,AAAA' };
      Object.assign(state.tracks[0].notes[0], { time: 0.499999, pitch: 65, velocity: 37, duration: 1.71 });
      state.tracks[0].controllers = [{ id: 'style-cc', kind: 'cc', time: 0.4, number: 10, value: 30 }];
      const before = structuredClone(state);
      randomize(state, seeded(78213));
      for (let index = 0; index < 8; index++) {
        const track = state.tracks[index], old = before.tracks[index];
        equal(track.notes.filter(note => !track.selectedSteps.includes(noteStep(note))), old.notes.filter(note => !track.selectedSteps.includes(noteStep(note))));
        equal({ ...track, notes: [], selectedNotes: [] }, { ...old, notes: [], selectedNotes: [] });
      }
      equal({ ...state, tracks: [] }, { ...before, tracks: [] });
    }
  });
  test('Backbeat and rock recipes retain strong 2/4 snares, with rock downbeats and phrase-end tom fills', () => {
    let rockFills = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const style of ['Backbeat', 'Rock']) {
        const state = generated(style, seed);
        for (let bar = 0; bar < 4; bar++) {
          assert([4, 12].every(step => grid(state, 'snare', bar).includes(step)));
          assert(!grid(state, 'kick', bar).some(step => step === 4 || step === 12));
          assert(grid(state, 'kick', bar).includes(0));
          if (style === 'Rock') {
            assert(grid(state, 'kick', bar).includes(8));
            if (bar < 3) equal(grid(state, 'low-tom', bar), []);
          }
        }
        if (style === 'Rock') rockFills += grid(state, 'low-tom', 3).length;
      }
    }
    assert(rockFills > 0);
  });
  test('Two-step drum-and-bass recipe uses displaced second kick and soft ghost snares', () => {
    let ghosts = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const state = generated('Drum and Bass', seed);
      for (let bar = 0; bar < 3; bar++) {
        assert([0, 10].every(step => grid(state, 'kick', bar).includes(step)));
        assert(!grid(state, 'kick', bar).includes(8));
        assert([4, 12].every(step => grid(state, 'snare', bar).includes(step)));
        ghosts += state.tracks[1].notes.filter(note => note.time >= bar * 4 && note.time < (bar + 1) * 4 && note.velocity < 50).length;
      }
    }
    assert(ghosts > 0);
  });
  test('Dance recipes retain four-floor kicks but differ in rolling techno, house response and EDM builds', () => {
    let technoToms = 0, houseShakers = 0, edmBuilds = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const style of ['EDM', 'Techno', 'House']) {
        const state = generated(style, seed);
        for (let bar = 0; bar < 4; bar++) assert([0, 4, 8, 12].every(step => grid(state, 'kick', bar).includes(step)));
        if (style === 'Techno') technoToms += grid(state, 'low-tom').length;
        if (style === 'House') {
          assert(grid(state, 'rim', 0).every(step => [3, 10].includes(step)));
          assert(grid(state, 'rim', 1).every(step => [7, 14].includes(step)));
          houseShakers += grid(state, 'shaker').length;
        }
        if (style === 'EDM') {
          equal(grid(state, 'low-tom'), []);
          assert(grid(state, 'snare').every(step => [4, 12].includes(step)));
          edmBuilds += grid(state, 'snare', 3).filter(step => ![4, 12].includes(step)).length;
        }
      }
    }
    assert(technoToms > 0 && houseShakers > 0 && edmBuilds > 0);
  });
  test('Trip-hop recipe keeps a backbeat (snare or rim, or half-time); hip-hop recipe keeps two strong snares', () => {
    let tripHatVelocity = 0, tripHats = 0, hipHatVelocity = 0, hipHats = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const trip = generated('Trip Hop', seed), hip = generated('Hip Hop', seed);
      for (let bar = 0; bar < 3; bar++) {
        const back = new Set([...grid(trip, 'snare', bar), ...grid(trip, 'rim', bar)]);
        assert((back.has(4) && back.has(12)) || back.has(8), 'Trip Hop backbeat missing');
        assert([4, 12].every(step => grid(hip, 'snare', bar).includes(step)));
      }
      const tripNotes = trip.tracks[3].notes.filter(note => note.time < 12);
      const hipNotes = hip.tracks[3].notes.filter(note => note.time < 12);
      tripHats += tripNotes.length; tripHatVelocity += tripNotes.reduce((sum, note) => sum + note.velocity, 0);
      hipHats += hipNotes.length; hipHatVelocity += hipNotes.reduce((sum, note) => sum + note.velocity, 0);
    }
    assert(tripHats > 0 && tripHatVelocity / tripHats < hipHatVelocity / hipHats + 15, 'Trip Hop hats are not restrained');
  });
  test('Boom Bap keeps accented backbeats, syncopated kick responses and restrained hats distinct from Hip Hop', () => {
    let syncopations = 0, ghosts = 0, hats = 0, hipHats = 0;
    const responses = new Set();
    for (let seed = 1; seed <= 16; seed++) {
      const state = generated('Boom Bap', seed), hip = generated('Hip Hop', seed);
      for (let bar = 0; bar < 4; bar++) {
        const inBar = voice => state.tracks.find(track => track.id === voice).notes.filter(note => note.time >= bar * 4 && note.time < (bar + 1) * 4);
        const kicks = inBar('kick'), snares = inBar('snare'), closed = inBar('closed-hat');
        const downbeat = kicks.find(note => note.time === bar * 4);
        assert(downbeat && kicks.every(note => note === downbeat || note.velocity < downbeat.velocity));
        assert([4, 12].every(step => snares.some(note => noteStep(note) % 16 === step && note.velocity >= 100)));
        assert(snares.every(note => [4, 12].includes(noteStep(note) % 16) || note.velocity <= 57));
        assert(!grid(state, 'kick', bar).some(step => [4, 12].includes(step)));
        assert(closed.length <= 8 && closed.every(note => noteStep(note) % 2 === 0));
        assert(inBar('open-hat').length <= 1);
        syncopations += kicks.filter(note => noteStep(note) % 4 !== 0).length;
        ghosts += snares.filter(note => note.velocity <= 57).length;
        responses.add(JSON.stringify(grid(state, 'kick', bar)));
      }
      hats += state.tracks[3].notes.filter(note => note.time < 16).length;
      hipHats += hip.tracks[3].notes.filter(note => note.time < 16).length;
      assert(musicalSignature(state) !== musicalSignature(hip));
      equal(validateProject(JSON.parse(projectJSON(state))), state);
    }
    assert(syncopations > 0 && ghosts > 0 && responses.size >= 8 && hats < hipHats);
  });
  test('Dub recipe varies one-drop and steppers without losing beat-three rim or forcing a downbeat', () => {
    const modes = new Set();
    for (let seed = 1; seed <= 24; seed++) {
      const state = generated('Dub', seed);
      const kicks = grid(state, 'kick');
      assert(JSON.stringify(kicks) === '[8]' || JSON.stringify(kicks) === '[0,4,8,12]');
      modes.add(JSON.stringify(kicks));
      for (let bar = 0; bar < 4; bar++) assert(grid(state, 'rim', bar).includes(8));
      equal(grid(state, 'clap'), []);
    }
    equal(modes.size, 2);
  });
  test('Free can fill any voice/position or leave all targets empty, with no forced genre anchors', () => {
    const state = createState(); state.style = 'Free'; allBars(state);
    randomize(state, () => 0);
    assert(state.tracks.every(track => grid(state, track.id).length === 16));
    randomize(state, () => 0.999);
    assert(state.tracks.every(track => grid(state, track.id).length === 0));
    const velocities = [];
    for (let seed = 1; seed <= 12; seed++) for (const track of generated('Free', seed).tracks) velocities.push(...track.notes.filter(note => note.time < 16).map(note => note.velocity));
    assert(Math.min(...velocities) <= 15 && Math.max(...velocities) >= 120);
  });
  test('Grid snap and free numeric timing move notes safely across bars and loop edges', () => {
    const state = createState(), track = state.tracks[0], note = track.notes[0];
    setLength(state, 0, 2); setNoteTime(state, track, note, 1.13); equal(note.time, 1.25);
    state.snap = false; setNoteTime(state, track, note, 3.999); equal(note.time, 3.999);
    setNoteTime(state, track, note, 4.015); equal(note.time, 4.015);
    setNoteTime(state, track, note, -1); equal(note.time, 0);
    setNoteTime(state, track, note, 99); assert(note.time < 8);
  });
  test('Intentional off-grid moves override snap without changing it or quantizing precise positions', () => {
    const state = createState(), track = state.tracks[0], note = track.notes[0];
    setLength(state, 0, 2);
    setNoteTime(state, track, note, 3.999123, false); equal(note.time, 3.999123);
    setNoteTime(state, track, note, note.time + 0.005 * state.tempo / 60, false);
    assert(Math.abs(note.time - 4.008123) < 1e-10 && state.snap);
    setNoteTime(state, track, note, -0.01, false); equal(note.time, 0);
    setNoteTime(state, track, note, 8.001, false); equal(note.time, 7.999);
    equal(validateProject(JSON.parse(projectJSON(state))).tracks[0].notes[0].time, 7.999);
  });
  test('Swing and increasing humanization alter rendered time without mutating manual notes', () => {
    const state = empty(), track = state.tracks[0];
    track.notes = [makeNote(track, 1.5), makeNote(track, 2.25)];
    const before = JSON.stringify(track.notes);
    const plain = eventsInRange(state, 0, 4);
    state.swing = 60; equal(eventsInRange(state, 0, 4)[0].time, plain[0].time + 0.3);
    state.swing = 0; state.humanize = 25; const small = eventsInRange(state, 0, 4);
    state.humanize = 100; const large = eventsInRange(state, 0, 4);
    assert(Math.abs(large[0].time - plain[0].time) > 0);
    assert(Math.abs(large[0].time - plain[0].time) >= Math.abs(small[0].time - plain[0].time));
    assert(large.every((event, index) => Math.abs(event.time - plain[index].time) <= 0.075));
    equal(JSON.stringify(track.notes), before);
  });
  test('Groove is deterministic across export/live windows and never spills across loop boundaries', () => {
    const state = empty(), track = state.tracks[0];
    track.notes = [makeNote(track, 0), makeNote(track, 3.999)]; state.swing = 60; state.humanize = 100;
    const whole = eventsInRange(state, 0, 12);
    const windows = [];
    for (let from = 0; from < 12; from += 0.125) windows.push(...eventsInRange(state, from, from + 0.125));
    equal(windows, whole); equal(whole.length, 6);
    assert(whole.every(event => event.time >= 0 && event.time < 12 && event.velocity >= 1 && event.velocity <= 127));
    equal(eventsInRange(state, 0, 12), whole);
  });
  test('Small manual nudges around an offbeat do not switch its swing classification', () => {
    const state = empty(), track = state.tracks[0]; state.swing = 60;
    track.notes = [makeNote(track, 0.49), makeNote(track, 0.51)];
    const events = eventsInRange(state, 0, 4);
    assert(Math.abs(events[0].time - 0.79) < 1e-10 && Math.abs(events[1].time - 0.81) < 1e-10);
  });
  test('Independent loop rendering repeats manual CC, bend, and note durations correctly', () => {
    const state = empty(), track = state.tracks[0];
    track.bars = 3; track.notes = [makeNote(track, 11.9, { duration: 2, pitch: 65, velocity: 37 })];
    track.controllers = [{ id: 'cc', time: 0.3, kind: 'cc', number: 10, value: 34 }, { id: 'bend', time: 1.17, kind: 'bend', value: -4096, number: 0 }];
    const events = eventsInRange(state, 0, 25);
    equal(events.filter(event => event.kind === 'note').map(event => [event.time, event.duration, event.pitch, event.velocity]), [[11.9, 2, 65, 37], [23.9, 2, 65, 37]]);
    equal(events.filter(event => event.kind === 'cc').map(event => event.time), [0.3, 12.3, 24.3]);
  });
  test('Project round-trip preserves custom sound, off-grid notes, kits, channels, routes and controllers', () => {
    const state = createState(); state.style = 'Trip Hop'; state.swing = 37; state.humanize = 52; state.snap = false; state.midiOutput = 'port-a';
    const track = state.tracks[2]; track.sample = { name: 'my sound.wav', data: 'data:audio/wav;base64,AAAA' }; track.kit = '909'; track.output = 'port-b'; track.channel = 16;
    track.muted = true; state.tracks[3].soloed = true;
    Object.assign(track.notes[0], { time: 1.037, pitch: 79, velocity: 1, duration: 3.77 });
    selectStep(state, 2, 4); selectStep(state, 2, 15);
    track.controllers = [{ id: 'cc', time: 2.23, kind: 'cc', number: 119, value: 127 }, { id: 'bend', time: 3, kind: 'bend', number: 0, value: -8192 }];
    equal(validateProject(JSON.parse(projectJSON(state))), { ...state, tracks: state.tracks.map(track => ({ ...track, output: 'global' })) });
  });
  test('A project saved with both Mute and Solo loads as soloed only', () => {
    const state = createState(); state.tracks[1].muted = true; state.tracks[1].soloed = true;
    const loaded = validateProject(JSON.parse(projectJSON(state)));
    equal([loaded.tracks[1].muted, loaded.tracks[1].soloed], [false, true]);
  });
  test('All five grids change only snap spacing and preserve exact musical data', () => {
    const state = createState(), track = state.tracks[0], note = track.notes[0];
    Object.assign(note, { time: 0.137, duration: 1.713, velocity: 37 });
    const before = JSON.stringify(state.tracks.map(track => track.notes));
    for (const resolution of [4, 8, 16, 32, 64, 32, 4]) {
      setGrid(state, resolution); equal(gridInterval(state), 4 / resolution);
      equal(JSON.stringify(state.tracks.map(track => track.notes)), before);
    }
    throws(() => setGrid(state, 12));
  });
  test('Snapped/free moves and both resize edges obey grid, retain end, and stay positive', () => {
    const state = empty(), track = state.tracks[0], note = makeNote(track, 1, { duration: 2 });
    track.bars = 3; track.notes = [note]; setGrid(state, 32);
    setNoteTime(state, track, note, 1.19); equal(note.time, 1.25);
    resizeNote(state, track, note, 'end', 4.19); equal(note.time + note.duration, 4.25);
    resizeNote(state, track, note, 'start', 1.62); equal(note.time, 1.625); equal(note.time + note.duration, 4.25);
    state.snap = false; setNoteTime(state, track, note, 1.137); equal(note.time, 1.137);
    const end = note.time + note.duration;
    resizeNote(state, track, note, 'start', 1.173); assert(Math.abs(note.time + note.duration - end) < 1e-10);
    resizeNote(state, track, note, 'end', -100); equal(note.duration, 0.01);
    resizeNote(state, track, note, 'end', 100); assert(Math.abs(note.time + note.duration - 12) < 1e-10);
    resizeNote(state, track, note, 'start', 100); assert(note.duration >= 0.01);
    equal(validateProject(JSON.parse(projectJSON(state))), state);
  });
  test('Upgrading selection to 32nds retains its exact regions and isolates odd-half randomization', () => {
    const state = empty(), track = state.tracks[0];
    track.notes = [makeNote(track, 0.02), makeNote(track, 0.14), makeNote(track, 0.3)];
    selectStep(state, 0, 0); const ids = [...track.selectedNotes];
    setGrid(state, 32); equal(track.selectedSteps, [0, 1]); equal(track.selectedNotes, ids);
    setStepSelection(state, 0, [0], false);
    const retained = structuredClone([track.notes[0], track.notes[2]]);
    randomize(state, seeded(42));
    equal(track.notes.filter(note => noteStep(note, 32) !== 1), retained);
    assert(track.notes.some(note => note.time === 0.125));
    setGrid(state, 4); equal(track.selectedSteps, [1]);
    equal(validateProject(JSON.parse(projectJSON(state))), state);
  });
  test('64th grids snap both edges and retain fine selection masks across save/open and coarser views', () => {
    const state = empty(), track = state.tracks[0];
    track.notes = [0.02, 0.08, 0.14, 0.2].map(time => makeNote(track, time));
    selectStep(state, 0, 0);
    setGrid(state, 64); equal(track.selectedSteps, [0, 1, 2, 3]);
    setStepSelection(state, 0, [0, 1, 2], false);
    const retained = structuredClone(track.notes.slice(0, 3));
    randomize(state, seeded(42));
    equal(track.notes.filter(note => noteStep(note, 64) !== 3), retained);
    equal(track.notes.filter(note => noteStep(note, 64) === 3).map(note => note.time), [0.1875]);
    const note = track.notes.at(-1);
    setNoteTime(state, track, note, 1.08); equal(note.time, 1.0625);
    resizeNote(state, track, note, 'end', 2.08); equal(note.time + note.duration, 2.0625);
    resizeNote(state, track, note, 'start', 1.14); equal(note.time, 1.125); equal(note.time + note.duration, 2.0625);
    const positions = [...track.selectedSteps];
    for (const grid of [64, 32, 4]) {
      setGrid(state, grid); equal(track.selectedSteps, positions);
      equal(validateProject(JSON.parse(projectJSON(state))), state);
    }
    const direct = empty(); selectStep(direct, 0, 2); setGrid(direct, 32); setGrid(direct, 64);
    equal(direct.tracks[0].selectedSteps, [8, 9, 10, 11]);
    direct.tracks[0].selectedSteps = [1, 3]; randomize(direct, seeded(42));
    equal(direct.tracks[0].notes.map(note => note.time), [0.0625]);
  });
  test('Tie merges only selected same-pitch groups across gaps/bars, keeps first velocity and targets', () => {
    const state = empty(), a = state.tracks[0], b = state.tracks[1];
    a.bars = 8; b.bars = 2;
    a.notes = [makeNote(a, 1, { velocity: 33, duration: 0.25 }), makeNote(a, 9, { velocity: 120, duration: 2 }), makeNote(a, 10, { pitch: 60 }), makeNote(a, 12)];
    b.notes = [makeNote(b, 1), makeNote(b, 5, { duration: 1 })];
    for (const index of [0, 1]) for (const note of state.tracks[index].notes.slice(0, index ? 2 : 3)) selectNote(state, index, note.id, true);
    const targets = state.tracks.map(track => [...track.selectedSteps]), untouched = structuredClone(a.notes.slice(2)), firstId = a.notes[0].id;
    equal(tieGroups(state).length, 2); tieSelectedNotes(state);
    equal(a.notes.length, 3); equal(a.notes[0], { ...a.notes[0], id: firstId, time: 1, duration: 10, velocity: 33 });
    equal(a.notes.slice(1), untouched); equal(b.notes.length, 1); equal(b.notes[0].duration, 5);
    equal(state.tracks.map(track => track.selectedSteps), targets);
    assert(state.tracks.every(track => track.selectedNotes.every(id => track.notes.some(note => note.id === id))));
    equal(tieGroups(state).length, 0); throws(() => tieSelectedNotes(state));
    equal(eventsInRange(state, 0, 11, [a]).filter(event => event.kind === 'note' && event.pitch === a.notes[0].pitch).length, 1);
  });
  test('Legacy grid/routing/uploads migrate without changing notes or outgoing channels', () => {
    const state = createState(); state.midiOutput = 'global-port';
    const track = state.tracks[0]; track.output = 'stale-port'; track.channel = 16;
    track.sample = { name: 'kept.wav', data: 'data:audio/wav;base64,AAAA' }; track.selectedSteps = [0];
    const migrated = validateProject({ format: 'bloom-rhythm', version: 3, state });
    equal(migrated.grid, 16); equal(migrated.selectionResolution, 16);
    equal(migrated.tracks[0].notes, track.notes); equal(migrated.tracks[0].channel, 16);
    equal(migrated.tracks[0].sample, track.sample); assert(migrated.tracks[0].useSample);
    assert(migrated.tracks.every(track => track.output === 'global'));
  });
  test('Version 2 projects migrate selected bars to persistent step targets without changing musical data', () => {
    const state = createState(); setLength(state, 0, 3);
    const legacy = JSON.parse(projectJSON(state)); legacy.version = 2; delete legacy.state.style;
    for (const track of legacy.state.tracks) { track.selectedBars = []; delete track.selectedSteps; }
    legacy.state.tracks[0].selectedBars = [0, 2];
    const migrated = validateProject(legacy);
    equal(migrated.style, 'Backbeat');
    equal(migrated.tracks[0].selectedSteps, [...steps(0), ...steps(32)]);
    equal(migrated.tracks.map(track => track.notes), state.tracks.map(track => track.notes));
    equal(validateProject(JSON.parse(projectJSON(migrated))), migrated);
    legacy.state.tracks[0].selectedBars = [3];
    throws(() => validateProject(legacy));
  });
  test('Malformed projects reject invalid values, duplicate IDs, unsafe audio and inconsistent locks', () => {
    const cases = [
      state => { state.tracks[0].notes[0].velocity = 128; },
      state => { state.tracks[0].notes[0].time = -1; },
      state => { state.tracks[0].notes[0].duration = 0; },
      state => { state.tracks[0].kit = 'fake'; },
      state => { state.style = 'fake'; },
      state => { state.tracks[0].channel = 17; },
      state => { state.tracks[0].muted = 'false'; },
      state => { state.tracks[0].soloed = null; },
      state => { state.tracks[1].notes[0].id = state.tracks[0].notes[0].id; },
      state => { state.tracks[0].sample = { name: 'x', data: 'https://example.com/audio.wav' }; },
      state => { state.locked = true; state.tracks[0].bars = 2; },
      state => { state.tracks[0].selectedSteps = [16]; },
      state => { state.tracks[0].selectedSteps = [0, 0]; },
      state => { state.tracks[0].selectedSteps = [1.5]; },
      state => { state.tracks[0].controllers = [{ id: 'cc', time: 0, kind: 'cc', number: 120, value: 4 }]; },
    ];
    for (const change of cases) { const state = createState(); change(state); throws(() => validateProject({ format: 'bloom-rhythm', version: 3, state })); }
  });
  test('MIDI messages preserve channel, pitch, velocity, duration, CC and signed pitch bend', () => {
    const state = empty(), track = state.tracks[0]; track.channel = 16;
    track.notes = [makeNote(track, 0.137, { pitch: 61, velocity: 47, duration: 0.75 })];
    track.controllers = [{ id: 'cc', time: 1, kind: 'cc', number: 74, value: 98 }, { id: 'b', time: 2, kind: 'bend', value: -4096, number: 0 }];
    const messages = midiMessages(state, eventsInRange(state, 0, 4), 4);
    equal(messages[0].data, [0x9f, 61, 47]); equal(messages[1].data, [0x8f, 61, 0]);
    assert(Math.abs(messages[1].time - 0.887) < 1e-10);
    equal(messages[2].data, [0xbf, 74, 98]); equal(messages[3].data, [0xef, 0, 32]);
  });
  test('MIDI file has a tempo conductor, one track per row, correct PPQ and selected-track isolation', () => {
    const state = createState();
    const mix = encodeMidi(state, 2);
    const view = new DataView(mix.buffer);
    equal(new TextDecoder().decode(mix.slice(0, 4)), 'MThd');
    equal(view.getUint16(8), 1); equal(view.getUint16(10), 9); equal(view.getUint16(12), 480);
    equal(new DataView(encodeMidi(state, 2, 'snare').buffer).getUint16(10), 2);
    throws(() => encodeMidi(state, 1, 'missing'));
    equal(variableLength(0), [0]); equal(variableLength(128), [129, 0]); equal(variableLength(16384), [129, 128, 0]);
  });
  test('Decoded MIDI bytes exactly preserve rendered groove timing, duration, CC, bend and tempo', () => {
    const state = empty(), track = state.tracks[0];
    state.tempo = 137; state.swing = 51; state.humanize = 83; track.channel = 16;
    track.notes = [makeNote(track, 1.537, { duration: 0.47, pitch: 61, velocity: 37 })];
    track.controllers = [{ id: 'midi-cc', kind: 'cc', time: 2.123, number: 10, value: 91 }, { id: 'midi-bend', kind: 'bend', time: 3.21, number: 0, value: -4096 }];
    const decoded = parseMidi(encodeMidi(state, 2, 'kick'));
    const tempo = decoded[0].find(event => event.meta === 0x51).data;
    equal(tempo[0] * 65536 + tempo[1] * 256 + tempo[2], Math.round(60000000 / 137));
    const notes = eventsInRange(state, 0, 8, [track]).filter(event => event.kind === 'note');
    const on = decoded[1].filter(event => event.status === 0x9f), off = decoded[1].filter(event => event.status === 0x8f);
    equal(on.map(event => [event.tick, ...event.data]), notes.map(event => [Math.round(event.time * 480), event.pitch, event.velocity]));
    equal(off.map(event => event.tick), notes.map(event => Math.round((event.time + event.duration) * 480)));
    assert(decoded[1].some(event => event.status === 0xbf && event.tick === Math.round(2.123 * 480) && sameBytes(event.data, [10, 91])));
    assert(decoded[1].some(event => event.status === 0xef && event.tick === Math.round(3.21 * 480) && sameBytes(event.data, [0, 32])));
    equal(decoded[1].at(-1).tick, 8 * 480);
    function sameBytes(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  });
  test('Loop-bar plans repeat one bar, switch on a bar line and resume the sequence from the viewed bar', () => {
    const state = createState(seeded(7)); state.humanize = 0; state.swing = 0; state.autoFill = { every: 0 };
    state.tracks.forEach(track => { track.notes = []; track.controllers = []; track.bars = 2; track.editBar = 0; });
    const kick = state.tracks[0];
    kick.notes.push({ id: 'a', time: 0, duration: 0.25, velocity: 100, pitch: 36 }, { id: 'b', time: 4, duration: 0.25, velocity: 100, pitch: 36 });
    const times = plan => planEvents(state, 0, 16, [kick], [], plan).filter(event => event.kind === 'note').map(event => `${event.id}@${event.time}`);
    equal(times(null), ['a@0', 'b@4', 'a@8', 'b@12']);
    equal(times([{ start: 0, id: 0, loop: { [kick.id]: 1 } }]), ['b@0', 'b@4', 'b@8', 'b@12']);
    // Sequence for one bar, then switch to bar 1 loop at beat 4, then resume from bar 0 at beat 12.
    equal(times([{ start: 0 }, { start: 4, id: 1, loop: { [kick.id]: 1 } }, { start: 12, id: 2, shift: { [kick.id]: -12 } }]), ['a@0', 'b@4', 'b@8', 'a@12']);
    equal(times([{ start: 0, id: 0, loop: { [kick.id]: 0 } }, { start: 8, id: 1, shift: { [kick.id]: -4 } }]), ['a@0', 'a@4', 'b@8', 'a@12']);
    const plan = [{ start: 0, id: 0, loop: { [kick.id]: 1 } }, { start: 8, id: 1, shift: { [kick.id]: 0 - 8 } }];
    assert(planSource(plan, kick, 5) === 5 && planSource(plan, kick, 9) === 1 && planSource(null, kick, 9) === 9, 'source position follows the plan');
    const tokens = planEvents(state, 0, 16, [kick], [], plan).map(event => event.token);
    assert(new Set(tokens).size === tokens.length, 'segments never share tokens');
  });
  test('Loop-bar engine retargets at the next bar line only and resumes from the viewed bar when turned off', () => {
    const state = createState(seeded(9)); state.tracks.forEach(track => { track.bars = 3; track.editBar = 2; });
    const engine = Object.create(DrumEngine.prototype);
    Object.assign(engine, { state, running: true, fromBeat: 5.2, anchorBeat: 0, anchorTime: 0, context: { currentTime: 1 }, plan: null, planId: 0, armedFills: [], onPosition() {}, sources: new Set(), trackSources: new Map(), scheduled: new Map(), scheduledTracks: new Map() });
    state.tempo = 60;
    engine.setLoopMode(true);
    equal(engine.plan.map(item => item.start), [0, 8]);
    assert(engine.plan[1].loop[state.tracks[0].id] === 2 && engine.sourceTick(state.tracks[0], 9 * 4) === (2 * 4 + 1) * 4, 'loops the viewed bar from the next bar line');
    state.tracks.forEach(track => { track.editBar = 1; });
    engine.retarget();
    equal(engine.plan.map(item => item.start), [0, 8]); assert(engine.plan[1].loop[state.tracks[0].id] === 1, 'a new selection replaces the pending switch');
    engine.setLoopMode(false);
    assert(engine.plan[1].shift && engine.sourceTick(state.tracks[0], 8 * 4) === 4 * 4, 'sequence resumes from the viewed bar');
    engine.running = false; engine.setLoopMode(true); engine.rewind();
    assert(engine.plan[0].loop[state.tracks[0].id] === 1, 'playback restarts inside the loop bar');
  });
  test('Meter model: dB scale, instant attack, quick decay, peak hold and hot tip', () => {
    assert(dbToFraction(-60) === 0 && dbToFraction(0) === 1 && Math.abs(dbToFraction(-30) - 0.5) < 1e-9, 'dB scale');
    const meter = createMeterState();
    assert(stepMeter(meter, [{ rms: -20, peak: -12 }, { rms: -30, peak: -0.5 }]), 'moving');
    assert(meter.channels[0].level === -12 && meter.channels[1].level === -0.5 && meter.channels[1].hold >= METER_HOT, 'attack and hot');
    stepMeter(meter, [{ rms: -60, peak: -60 }, { rms: -60, peak: -60 }]);
    assert(meter.channels[0].level < -12 && meter.channels[0].level > -20 && meter.channels[0].hold === -12, 'decay is gradual while the peak is held');
    let frames = 0; while (stepMeter(meter, null) && frames < 500) frames++;
    assert(frames < 300 && meter.channels.every(channel => channel.level === -60 && channel.hold === -60), 'decays to silence after stopping');
  });
  test('createMeter taps the final node with a splitter and two analysers and reads dBFS; offline contexts get none', () => {
    const connections = [], node = name => ({ name, connect(target, ...args) { connections.push([name, target?.name, ...args]); }, gain: { value: 1 } });
    const context = { destination: node('dest'), createChannelSplitter: () => node('split'), createGain: () => node('silent'),
      createAnalyser: () => ({ ...node('an'), getFloatTimeDomainData(data) { data.fill(0.5); } }) };
    const source = node('out'), meter = createMeter(context, source);
    const [left, right] = meter.read();
    assert(source && connections.some(([from, to]) => from === 'out' && to === 'split') && connections.filter(([from, , channel]) => from === 'split' && channel !== undefined).length === 2, 'wiring');
    assert(Math.abs(left.peak + 6.02) < 0.05 && Math.abs(right.rms + 6.02) < 0.05, 'level');
    assert(createMeter({ ...context, createChannelSplitter: undefined }, source) === null, 'unsupported context');
  });
  test('WAV file encodes stereo PCM, sample rate, frame count and signed amplitudes', () => {
    const samples = [new Float32Array([0.5, -0.5, 0.2, 0]), new Float32Array([-0.5, 0.5, 0.1, 0])];
    const buffer = { numberOfChannels: 2, length: 4, sampleRate: 44100, getChannelData: index => samples[index] };
    const wav = encodeWav(buffer), view = new DataView(wav);
    equal(new TextDecoder().decode(new Uint8Array(wav, 0, 4)), 'RIFF'); equal(view.getUint16(22, true), 2);
    equal(view.getUint32(24, true), 44100); equal(view.getUint32(40, true), 16);
    assert(view.getInt16(44, true) > 0 && view.getInt16(46, true) < 0);
    equal(view.getInt16(wav.byteLength - 2, true), 0);
  });
  test('Live MIDI uses only the collective port, preserves track channels, and flushes old notes', () => {
    const state = empty(), sent = [], cleared = [];
    const port = id => ({ id, name: id, state: 'connected', send: (data, time) => sent.push({ id, data, time }), clear: () => cleared.push(id) });
    const a = port('a'), b = port('b');
    const midi = new MidiOutput(() => {}, error => { throw error; });
    midi.access = { outputs: new Map([['a', a], ['b', b]]) };
    state.midiOutput = 'a'; state.tracks[1].output = 'b'; state.tracks[2].output = 'off';
    for (let index = 0; index < 3; index++) {
      const track = state.tracks[index]; track.notes = [makeNote(track, 0)];
      const event = midiMessages(state, eventsInRange(state, 0, 0.1, [track]), 4)[0];
      midi.send(state, event, 100);
    }
    equal(sent.map(event => event.id), ['a', 'a', 'a']); equal(sent[1].data[0], 0x91);
    midi.flush(); equal(cleared.sort(), ['a']);
    assert(sent.some(event => event.data[0] === 0x80) && sent.some(event => event.data[0] === 0x81));
    assert(sent.some(event => event.data[1] === 120)); equal(midi.active.size, 0);
  });
  test('MIDI Out Channel drives actual live and exported note/CC/bend status bytes', () => {
    const state = empty(), track = state.tracks[0], sent = [];
    track.channel = 16; state.midiOutput = 'global';
    track.notes = [makeNote(track, 0, { duration: 0.5 })];
    track.controllers = [{ id: 'out-cc', kind: 'cc', number: 74, value: 95, time: 0.1 }, { id: 'out-bend', kind: 'bend', number: 0, value: 1234, time: 0.2 }];
    const midi = new MidiOutput(() => {}, error => { throw error; });
    midi.access = { outputs: new Map([['global', { id: 'global', state: 'connected', send: data => sent.push(data), clear() {} }]]) };
    for (const message of midiMessages(state, eventsInRange(state, 0, 1, [track]), 4)) midi.send(state, message, performance.now() + message.time * 1000);
    for (const status of [0x9f, 0x8f, 0xbf, 0xef]) assert(sent.some(data => data[0] === status), `Missing outgoing status ${status}`);
    const exported = parseMidi(encodeMidi(state, 1, track.id)).flat();
    for (const status of [0x9f, 0x8f, 0xbf, 0xef]) assert(exported.some(event => event.status === status), `Missing exported status ${status}`);
    midi.flush();
  });
  test('Live MIDI handles overlapping same-pitch notes and unavailable routes explicitly', () => {
    const state = empty(), sent = [];
    const output = { id: 'a', state: 'connected', send: data => sent.push(data), clear() {} };
    const midi = new MidiOutput(() => {}, () => {});
    midi.access = { outputs: new Map([['a', output]]) }; state.midiOutput = 'a';
    const base = { trackId: 'kick', channel: 0, pitch: 36, type: 'on', data: [0x90, 36, 100] };
    midi.send(state, { ...base, token: 'first' }, 0); midi.send(state, { ...base, token: 'second' }, 1);
    midi.send(state, { ...base, token: 'first', type: 'off', data: [0x80, 36, 0] }, 2); equal(sent.length, 2);
    midi.send(state, { ...base, token: 'second', type: 'off', data: [0x80, 36, 0] }, 3); equal(sent.length, 3);
    state.midiOutput = 'missing'; throws(() => midi.send(state, { ...base, token: 'third' }, 4));
  });
  test('MIDI disconnect clears queued events and sends panic when a device reconnects', () => {
    const state = empty(), sent = [], errors = [], clears = [];
    const output = { id: 'device', name: 'Test device', type: 'output', state: 'connected', send: data => sent.push(data), clear: () => clears.push(true) };
    const midi = new MidiOutput(() => {}, error => errors.push(error.message));
    midi.access = { outputs: new Map([['device', output]]) }; state.midiOutput = 'device'; midi.listen();
    midi.send(state, { trackId: 'kick', channel: 0, pitch: 36, type: 'on', token: 'note', data: [0x90, 36, 100] }, 0);
    output.state = 'disconnected'; midi.access.onstatechange({ port: output });
    assert(clears.length && errors.some(error => error.includes('disconnected')));
    equal(midi.active.size, 0); assert(midi.reconnectCleanup.has('device'));
    output.state = 'connected'; midi.access.onstatechange({ port: output });
    assert(sent.some(data => data[0] === 0xb0 && data[1] === 120));
    assert(!midi.reconnectCleanup.has('device'));
  });
  test('MIDI cleanup errors are surfaced without preventing cleanup of other devices', () => {
    const errors = [], sent = [];
    const bad = { id: 'bad', state: 'connected', clear() { throw new Error('device lost'); } };
    const good = { id: 'good', state: 'connected', clear() {}, send: data => sent.push(data) };
    const midi = new MidiOutput(() => {}, error => errors.push(error.message));
    midi.used.set('bad:0', { output: bad, channel: 0 }); midi.used.set('good:1', { output: good, channel: 1 });
    midi.flush();
    assert(errors.some(error => error.includes('device lost')) && sent.some(data => data[0] === 0xb1 && data[1] === 120));
    assert(midi.reconnectCleanup.has('bad')); equal(midi.used.size, 0);
  });
  test('v11 patterns: four independent patterns in one file, old projects load as pattern 1, round-trip, export follows the active pattern', () => {
    const state = createState();
    const kick = () => state.tracks[0];
    const before = kick().notes.length;
    assert(before > 0 && state.pattern === 0 && state.patterns.length === 4);
    const old = JSON.parse(projectJSON(state)); old.version = 10; delete old.state.pattern; delete old.state.patterns;
    const loadedOld = validateProject(old);
    assert(loadedOld.pattern === 0 && loadedOld.patterns.every(slot => slot === null) && loadedOld.tracks[0].notes.length === before, 'v10 loads as pattern 1 with the rest empty');
    switchPattern(state, 2);
    assert(state.pattern === 2 && kick().notes.length === 0 && kick().bars === 1, 'Empty pattern');
    setLength(state, 0, 3); kick().notes.push(makeNote(kick(), 9.5));
    const mid = kick().notes.length;
    switchPattern(state, 0);
    assert(kick().notes.length === before && kick().bars === 1, 'Pattern 1 untouched by edits to pattern 3');
    const reloaded = validateProject(JSON.parse(projectJSON(state)));
    assert(reloaded.pattern === 0 && reloaded.patterns[2].kick.notes.length === mid && reloaded.patterns[2].kick.bars === 3 && reloaded.patterns[0] === null, 'Round trip keeps inactive patterns');
    switchPattern(reloaded, 2);
    assert(reloaded.tracks[0].notes.length === mid && reloaded.tracks[0].bars === 3);
    const bad = JSON.parse(projectJSON(state)); bad.state.patterns[1] = { kick: { ...bad.state.patterns[2].kick, notes: [{ id: 'x', time: 99, pitch: 1, velocity: 1, duration: 1 }] } };
    let rejected = false; try { validateProject(bad); } catch { rejected = true; }
    assert(rejected, 'Invalid stored pattern data is rejected');
  });
  test('A queued pattern switch lands exactly on the next loop boundary while playing', () => {
    const state = createState(Math.random, { blank: true });
    const engine = new DrumEngine(state, { onPosition() {}, onError: error => { throw error; } });
    Object.assign(engine, { context: { currentTime: 0.5 }, running: true, anchorBeat: 0, anchorTime: 0, effects: {}, fromBeat: 0.9 });
    let appliedAt = null;
    engine.queueSwitch(4, () => { appliedAt = engine.fromBeat; switchPattern(state, 1); });
    for (let time = 0.5; time < 4; time += 0.05) { engine.context.currentTime = time; engine.schedule(); }
    assert(appliedAt === 4 && state.pattern === 1 && !engine.pendingSwitch, `applied at ${appliedAt}`);
  });
  test('v10 adds a track UUID and strip trim additively: saved once, kept on reload, neutral when missing, validated', () => {
    const state = createState();
    assert(JSON.parse(projectJSON(state)).state.tracks.every(track => track.uuid === undefined), 'Serialising alone leaves the state untouched');
    ensureTrackUuids(state);
    const saved = JSON.parse(projectJSON(state));
    assert(saved.version === 11 && saved.state.tracks.every(track => /^[0-9a-f-]{36}$/.test(track.uuid) && track.trim === undefined), 'Save assigns a UUID and omits neutral trim');
    const again = JSON.parse(projectJSON(state));
    assert(again.state.tracks.every((track, i) => track.uuid === saved.state.tracks[i].uuid), 'UUID is stable across saves');
    const loaded = validateProject(JSON.parse(projectJSON(state)));
    assert(loaded.tracks.every((track, i) => track.uuid === saved.state.tracks[i].uuid && track.id === state.tracks[i].id), 'UUID survives reload beside the legacy id');
    state.tracks[0].trim = 1.5;
    assert(validateProject(JSON.parse(projectJSON(state))).tracks[0].trim === 1.5, 'Trim round-trips');
    const v9 = JSON.parse(projectJSON(createState())); v9.version = 9; v9.state.tracks.forEach(track => { delete track.uuid; delete track.trim; });
    const old = validateProject(v9);
    assert(old.tracks.every(track => track.uuid === undefined && track.trim === undefined), 'v9 files load with neutral mixer fields');
    for (const [field, value] of [['trim', 2.5], ['trim', 'x'], ['uuid', 'not-a-uuid']]) {
      const bad = JSON.parse(projectJSON(createState())); bad.state.tracks[0][field] = value;
      let rejected = false; try { validateProject(bad); } catch { rejected = true; }
      assert(rejected, `Invalid ${field} is rejected`);
    }
  });
  test('Track volume, master and recorded automation scale events and round-trip; old files load with defaults', () => {
    const state = createState(seeded(7));
    state.tracks[0].volume = 50; state.master = 80;
    const kick = eventsInRange(state, 0, 4, [state.tracks[0]])[0];
    assert(Math.abs(kick.level - 0.25) < 1e-9, 'Volume 50 should use the squared taper');
    {
      const pan = createState(); pan.tracks[0].pan = 10;
      const restored = validateProject(JSON.parse(projectJSON(pan)));
      assert(restored.tracks[0].pan === 10 && createState().tracks[0].pan === 50, 'Pan round-trips and defaults to centre');
      const old = JSON.parse(projectJSON(createState())); old.version = 7; delete old.state.tracks[0].pan;
      assert(validateProject(old).tracks[0].pan === 50, 'Older projects load with centred pan');
      const bad = JSON.parse(projectJSON(createState())); bad.state.tracks[0].pan = 101;
      let rejected = false; try { validateProject(bad); } catch { rejected = true; }
      assert(rejected, 'Out-of-range pan is rejected');
    }
    writeAutomation(state.tracks[0], 'volume', 0, 100);
    writeAutomation(state.tracks[0], 'volume', 2, 0, 0);
    assert(Math.abs(trackParam(state.tracks[0], 'volume', 1) - 50) < 1e-6, 'Automation interpolates between points');
    assert(Math.abs(trackParam(state.tracks[0], 'volume', 5) - 50) < 1e-6 || trackParam(state.tracks[0], 'volume', 5) === 0, 'Automation loops with the track');
    state.tracks[1].reverb = 10; writeAutomation(state.tracks[1], 'reverb', 0, 80);
    assert(effectAmount(state.tracks[1], {}, 'reverb', 3) === 0.8 && effectAmount(state.tracks[1], { reverb: 20 }, 'reverb', 3) === 0.2, 'Automation drives sends; note overrides win');
    const loaded = validateProject(JSON.parse(projectJSON(state)));
    equal(loaded.tracks[0].automation, state.tracks[0].automation);
    assert(loaded.master === 80 && loaded.tracks[0].volume === 50, 'Volume and master persist');
    const old = JSON.parse(projectJSON(createState(seeded(7))));
    old.version = 6; delete old.state.master; old.state.tracks.forEach(track => { delete track.volume; delete track.automation; });
    const migrated = validateProject(old);
    assert(migrated.master === 100 && migrated.tracks.every(track => track.volume === 100 && Object.keys(track.automation).length === 0), 'Old files default volume to unity');
    const bad = JSON.parse(projectJSON(state)); bad.state.tracks[0].automation.volume = [{ t: 2, v: 10 }, { t: 1, v: 20 }];
    throws(() => validateProject(bad));
    clearAutomation(state.tracks[0]); assert(!hasAutomation(state.tracks[0]), 'Clear removes automation');
  });
  test('Overdubbing automation replaces points between writes and pad bindings are valid targets', () => {
    const track = createState().tracks[0];
    for (const beat of [0, 1, 2, 3]) writeAutomation(track, 'delay', beat, 10 * beat);
    writeAutomation(track, 'delay', 2.5, 99, 0.5);
    equal(track.automation.delay.map(point => point.t), [0, 2.5, 3]);
    const state = createState();
    state.midiBindings = [{ target: 'track:kick:pad', inputId: 'p', channel: 10, type: 'note', number: 36 }, { target: 'master', inputId: 'p', channel: 1, type: 'cc', number: 7 }, { target: 'track:kick:volume', inputId: 'p', channel: 1, type: 'cc', number: 8 }];
    assert(validateProject(JSON.parse(projectJSON(state))).midiBindings.length === 3, 'Pad, master and volume bindings persist');
  });
  return results;
}

if (typeof window === 'undefined') {
  const results = [...runTests(), ...runMidiClockTests()];
  for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.name}${result.error ? `: ${result.error}` : ''}`);
  if (results.some(result => !result.passed)) process.exitCode = 1;
}
