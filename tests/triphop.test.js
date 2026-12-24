import { TH_PATTERNS, TH_FILLS, validate, applyOp, clampToValid, generateTripHopBar, toVoiceBar } from '../triphop.js?v=225a73b';
import { createState, applyTripHopPattern, randomize, voiceOf, makeNote, eventsInRange, renderedNoteTime, validateProject, projectJSON, fillLibrary, ensureFillTracks, fillTrack, addTrack } from '../core.js?v=225a73b';

export function runTripHopTests() {
  const results = [];
  const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, error: error.message }); } };
  const assert = (value, message = 'Assertion failed') => { if (!value) throw new Error(message); };
  const seeded = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  test('All six Trip Hop patterns and six fills follow the spec data and validate', () => {
    assert(TH_PATTERNS.length === 6 && TH_FILLS.length === 6, 'Missing patterns or fills');
    for (const pattern of TH_PATTERNS) { const result = validate(pattern); assert(!result.errors.length, `${pattern.id}: ${JSON.stringify(result.errors)}`); }
  });
  test('Trip Hop rule violations are detected and repaired to the nearest valid value', () => {
    const bad = JSON.parse(JSON.stringify(TH_PATTERNS[0]));
    bad.tracks.kick[4] = 80; bad.tracks.hat_o[2] = 60; bad.tracks.hat_c[2] = 58;
    const codes = validate(bad).errors.map(error => error.code);
    assert(codes.includes('E_KICK_STEP') && codes.includes('E_HAT_OVERLAP'), `Missed errors ${codes}`);
    const fixed = clampToValid(bad);
    assert(!validate(fixed.pattern).errors.length && fixed.fixes.length, 'Repair left errors or gave no notice');
    assert(fixed.pattern.tracks.kick[4] === 0 && fixed.pattern.tracks.kick.some((v, i) => v && [3, 5].includes(i)), 'Kick was not moved to a neighbour step');
    assert(applyOp(TH_PATTERNS[0], { op: 'remove_hit', track: 'kick', step: 0 }).ok === false, 'Step 1 kick must be protected');
  });
  test('Trip Hop randomization is seeded from the six patterns, varies, and always stays valid', () => {
    const seen = new Set(), seeds = new Set();
    for (let seed = 1; seed <= 150; seed++) {
      const random = seeded(Math.imul(seed, 2654435761) >>> 0), phrase = {}, { pattern } = generateTripHopBar(random, phrase);
      seeds.add(phrase.thSeed);
      const result = validate({ ...pattern, bpm: undefined, swing: undefined });
      assert(!result.errors.length, `Seed ${seed}: ${JSON.stringify(result.errors)}`);
      assert(pattern.tracks.kick[0] >= 100, 'Step 1 kick lost');
      seen.add(JSON.stringify(pattern.tracks));
    }
    assert(seeds.size === 6, 'Not every pattern is used as a seed');
    assert(seen.size > 60, 'Randomization barely varies');
    assert(!seen.has(JSON.stringify(TH_PATTERNS[0].tracks)) || seen.size > 6, 'Output is just the six patterns');
  });
  test('Loading a Trip Hop pattern fills every active bar and sets tempo and swing; the dice use the style', () => {
    const state = createState(seeded(2));
    state.tracks.forEach(track => { track.bars = 2; });
    applyTripHopPattern(state, 'TH-03');
    assert(state.tempo === 70 && state.swing === 8, 'Tempo or swing defaults not applied');
    const snare = state.tracks.find(track => track.id === 'snare').notes;
    assert(snare.some(note => note.time === 2) && snare.some(note => note.time === 6), 'Half-time backbeat missing in bar 1 or 2');
    state.style = 'Trip Hop';
    randomize(state, seeded(7));
    assert(state.tracks.find(track => track.id === 'kick').notes.some(note => note.time === 0 && note.velocity >= 100), 'Dice lost the step 1 kick');
    assert(Object.keys(toVoiceBar(TH_PATTERNS[5])).includes('low-tom'), 'Congas not mapped');
  });
  const one = (mutate = () => {}) => {
    const state = createState(seeded(1), { blank: true }), track = state.tracks[0];
    const note = makeNote(track, 1, { velocity: 100 }); track.notes.push(note); mutate(state, track, note);
    return { state, track, note };
  };
  test('Micro-timing and laid-back offsets shift rendered time in milliseconds after swing', () => {
    const { state, track, note } = one((s, t, n) => { n.micro = 20; t.offset = 10; s.tempo = 120; });
    const base = note.time;
    const shifted = eventsInRange(state, 0, 4)[0].time;
    assert(Math.abs((shifted - base) * 0.5 - 0.030) < 1e-9, 'Expected 30 ms (0.06 beat at 120 BPM)');
    assert(Math.abs(renderedNoteTime(state, track, note, 0) - shifted) < 1e-12, 'Rendered time and events disagree');
  });
  test('Per-track swing amount scales swing, and 0% leaves the grid straight', () => {
    const { state, track } = one((s, t, n) => { n.time = 0.5; s.swing = 40; t.swingAmt = 50; });
    const half = eventsInRange(state, 0, 4)[0].time; track.swingAmt = 0;
    assert(Math.abs(half - 0.5 - 0.1) < 1e-9 && eventsInRange(state, 0, 4)[0].time === 0.5, 'Swing amount did not scale');
  });
  test('Probability is seeded and repeatable; flam adds a quieter grace note before the hit', () => {
    const { state, track, note } = one((s, t, n) => { n.prob = 0; });
    assert(eventsInRange(state, 0, 4).length === 0, '0% note still played');
    note.prob = 100; delete note.prob; note.flam = true;
    const events = eventsInRange(state, 0, 4);
    assert(events.length === 2 && events[0].time < events[1].time && events[0].velocity === Math.round(events[1].velocity * 0.55), 'Flam grace note missing');
    note.prob = 50; track.notes = Array.from({ length: 40 }, (_, i) => makeNote(track, i % 4, { velocity: 90, prob: 50, id: `p${i}` }));
    const a = JSON.stringify(eventsInRange(state, 0, 4)), b = JSON.stringify(eventsInRange(state, 0, 4));
    assert(a === b && a.length > 2, 'Probability is not repeatable');
  });
  test('Humanize velocity jitter never moves a hit across the ghost boundary', () => {
    const { state, track } = one(s => { s.humanize = 100; });
    track.notes = Array.from({ length: 64 }, (_, i) => makeNote(track, i / 16, { velocity: i % 2 ? 46 : 45, id: `h${i}` }));
    for (const event of eventsInRange(state, 0, 4)) assert((event.velocity >= 46) === (Number(event.id.slice(1)) % 2 === 1), 'Jitter crossed the zone boundary');
  });
  test('Project format 9 round-trips new fields; version 8 loads with neutral defaults; bad values are rejected', () => {
    const { state } = one((s, t, n) => { n.micro = -12; n.prob = 70; n.flam = true; t.tune = 3; t.decay = 60; t.swingAmt = 40; t.offset = -5; });
    const loaded = validateProject(JSON.parse(projectJSON(state)));
    assert(loaded.tracks[0].tune === 3 && loaded.tracks[0].notes[0].micro === -12 && loaded.tracks[0].notes[0].flam === true, 'Fields lost');
    const old = JSON.parse(projectJSON(createState(seeded(1), { blank: true }))); old.version = 8;
    for (const track of old.state.tracks) for (const key of ['tune', 'decay', 'swingAmt', 'offset']) delete track[key];
    assert(validateProject(old).tracks[0].decay === 100, 'v8 defaults wrong');
    const bad = JSON.parse(projectJSON(state)); bad.state.tracks[0].notes[0].micro = 50;
    let threw = false; try { validateProject(bad); } catch { threw = true; }
    assert(threw, 'Out-of-range micro-timing accepted');
  });
  const barEvents = (state, fills, from = 0, to = 12) => eventsInRange(state, from, to, state.tracks, fills).filter(event => event.kind === 'note');
  test('A fill clears its parts only inside its window and adds hits without touching note arrays', () => {
    const state = createState(seeded(1), { blank: true });
    applyTripHopPattern(state, 'TH-01');
    const before = JSON.stringify(state.tracks);
    const fill = fillLibrary(state).find(item => item.id === 'FL-01');
    const plain = barEvents(state, []), filled = barEvents(state, [{ fill, start: 0 }]);
    assert(JSON.stringify(state.tracks) === before, 'Fill was baked into the pattern');
    const snare = event => event.trackId === 'snare';
    assert(filled.filter(snare).filter(event => event.time < 3).length === plain.filter(snare).filter(event => event.time < 3).length, 'Notes before the window changed');
    assert(filled.filter(snare).filter(event => event.time >= 3 && event.time < 4).length === 4, 'Snare drag hits missing');
    assert(plain.filter(snare).filter(event => event.time >= 4).length === filled.filter(snare).filter(event => event.time >= 4).length, 'Later bars changed');
  });
  test('The bar after a fill gets +5 kick velocity on its downbeat and auto-fill repeats deterministically', () => {
    const state = createState(seeded(1), { blank: true });
    applyTripHopPattern(state, 'TH-01');
    const fill = fillLibrary(state).find(item => item.id === 'FL-03');
    const kickAt = (events, time) => events.find(event => event.trackId === 'kick' && Math.abs(event.time - time) < 0.1)?.velocity;
    const plain = barEvents(state, []), filled = barEvents(state, [{ fill, start: 0 }]);
    assert(kickAt(filled, 4) === Math.min(127, kickAt(plain, 4) + 5), 'Downbeat boost missing');
    state.autoFill = { every: 4, fillId: 'FL-03' };
    const auto = eventsInRange(state, 0, 20), again = eventsInRange(state, 0, 20);
    assert(JSON.stringify(auto) === JSON.stringify(again) && auto.some(event => event.token.startsWith('fill:FL-03:12:')), 'Auto-fill missing on the 4th bar');
    assert(!auto.some(event => event.token.startsWith('fill:FL-03:0:') || event.token.startsWith('fill:FL-03:4:')), 'Auto-fill fired early');
  });
  test('Fills needing lanes create tom and reverse-swell tracks within the limit, and user fills validate and round-trip', () => {
    const state = createState(seeded(1), { blank: true });
    const library = fillLibrary(state);
    assert(!state.tracks.some(track => track.voice === 'rev-swell'), 'Reverse swell must not be a default track');
    const added = ensureFillTracks(state, library.find(item => item.id === 'FL-02')).concat(ensureFillTracks(state, library.find(item => item.id === 'FL-04')));
    assert(added.length === 5 && fillTrack(state, 'tom_floor')?.name === 'Tom floor' && fillTrack(state, 'crash_rev')?.voice === 'rev-swell', `Lanes ${added}`);
    assert(ensureFillTracks(state, library.find(item => item.id === 'FL-02')).length === 0, 'Lanes duplicated');
    state.fills.push({ id: 'UF-1', name: 'Mine', from: 15, to: 16, clear: ['kick'], hits: [{ role: 'snare', step: 16, vel: 90, reverb: 50 }] });
    state.autoFill = { every: 8, fillId: 'UF-1' };
    const loaded = validateProject(JSON.parse(projectJSON(state)));
    assert(JSON.stringify(loaded.fills) === JSON.stringify(state.fills) && loaded.autoFill.every === 8, 'Fills lost');
    const bad = JSON.parse(projectJSON(state)); bad.state.fills[0].hits[0].step = 3;
    let threw = false; try { validateProject(bad); } catch { threw = true; }
    assert(threw, 'Hit outside the fill window accepted');
    const old = JSON.parse(projectJSON(createState(seeded(1), { blank: true }))); delete old.state.fills; delete old.state.autoFill; old.version = 8;
    assert(validateProject(old).fills.length === 0, 'Old projects must load without fills');
  });
  return results;
}
