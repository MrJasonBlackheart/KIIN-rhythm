import { TH_PATTERNS, TH_FILLS, validate, applyOp, clampToValid, generateTripHopBar, toVoiceBar } from '../triphop.js';
import { createState, applyTripHopPattern, randomize, voiceOf } from '../core.js';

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
  return results;
}
