// Run: node shared/mixer/params.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PARAMS, PARAM_INDEX, noteMs, IMPLEMENTED_REVERB_MODES } from './params.js?v=28e7b81';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const ids = new Set(PARAMS.map((p) => p.id));
assert.equal(ids.size, PARAMS.length, 'parameter ids are unique');
for (const p of PARAMS) {
  assert.ok(p.min < p.max, `${p.id} range`);
  assert.ok(p.def >= p.min && p.def <= p.max, `${p.id} default inside range`);
  assert.ok(['master', 'reverb', 'delay', 'input'].includes(p.scope), `${p.id} scope`);
}
assert.equal(PARAM_INDEX['master.gain'], 0, 'indices are append-only: master.gain stays 0');
assert.deepEqual(IMPLEMENTED_REVERB_MODES, [0, 1, 2]);

// 120 BPM: quarter = 500 ms.
assert.equal(noteMs(120, 4), 500);
assert.equal(noteMs(120, 8), 250);
assert.equal(noteMs(120, 8, 'dotted'), 375);
assert.ok(Math.abs(noteMs(120, 8, 'triplet') - 166.6667) < 1e-3);
assert.equal(noteMs(90, 16), 60000 / 90 / 4);

// The C++ header must be regenerated whenever this list changes.
execFileSync('node', [path.join(root, 'tools/gen-params.mjs'), '--check'], { stdio: 'inherit' });
console.log('params tests passed');
