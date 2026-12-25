// Run: node KIIN-studio/audition.test.mjs
import assert from 'node:assert/strict';
import { SOURCES } from './dry-sources.js?v=980d7b2';
import { PARAMS } from '../shared/mixer/params.js?v=980d7b2';
import { REVERB_PRESETS, DELAY_PRESETS } from '../shared/mixer/presets.js?v=980d7b2';

for (const [id, s] of Object.entries(SOURCES)) {
  for (const sr of [44100, 48000]) {
    const b = s.make(sr);
    assert.ok(b.length > sr * 0.05, `${id} has length`);
    let peak = 0;
    for (const v of b) { assert.ok(Number.isFinite(v), `${id} finite`); peak = Math.max(peak, Math.abs(v)); }
    assert.ok(peak > 0.1 && peak <= 0.75, `${id} peak ${peak}`);
  }
}
assert.deepEqual(SOURCES.make?.(44100) ?? null, null);

const byId = Object.fromEntries(PARAMS.map((p) => [p.id, p]));
for (const mode of [0, 1, 2]) assert.ok(REVERB_PRESETS.filter((p) => p.mode === mode).length >= 3, `3+ presets for mode ${mode}`);
const names = new Set();
for (const p of [...REVERB_PRESETS, ...DELAY_PRESETS]) {
  assert.ok(!names.has(p.name), `unique name ${p.name}`); names.add(p.name);
  for (const [id, v] of Object.entries(p.values)) {
    assert.ok(byId[id], `${p.name}: ${id} exists`);
    assert.ok(v >= byId[id].min && v <= byId[id].max, `${p.name}: ${id}=${v} in range`);
  }
}
console.log('audition tests passed');
