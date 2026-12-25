// Run: node shared/engine-web/wasm.test.mjs
// Loads the committed .wasm exactly as the worklet does and renders silently in Node.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PARAM_INDEX, PARAM_COUNT } from '../mixer/params.js?v=c6a31e9';

const dir = path.dirname(fileURLToPath(import.meta.url));
const x = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.join(dir, 'kiin-engine.wasm'))), {}).exports;
assert.equal(x.kiin_param_count(), PARAM_COUNT, 'wasm and params.js agree on the parameter count');

const fs0 = 48000, frames = 128;
x.kiin_init(fs0);
const mem = x.memory.buffer;
const inL = new Float32Array(mem, x.kiin_input_l(0), 512), inR = new Float32Array(mem, x.kiin_input_r(0), 512);
const outL = new Float32Array(mem, x.kiin_output_l(), 512);
x.kiin_set_input_active(0, 1);

function render(seconds, gen) {
  const out = [];
  for (let b = 0; b < Math.ceil(seconds * fs0 / frames); b++) {
    for (let i = 0; i < frames; i++) { const v = gen(b * frames + i); inL[i] = v; inR[i] = v; }
    x.kiin_process(frames);
    out.push(...outL.subarray(0, frames));
  }
  return out;
}

// Default: pass-through is unchanged (sends are 0).
const pass = render(0.1, (i) => (i === 5 ? 1 : 0));
assert.equal(pass[5], 1, 'pass-through impulse unchanged with default sends');

// Reverb send makes a tail.
x.kiin_set_input_param(0, PARAM_INDEX['input.reverbSend'], 1);
x.kiin_set_param(PARAM_INDEX['reverb.level'], 1);
render(0.3, () => 0); // settle send smoothing
const tail = render(2, (i) => (i === 0 ? 1 : 0));
const late = tail.slice(fs0 * 0.5, fs0 * 1.5);
assert.ok(late.some((v) => Math.abs(v) > 1e-4), 'reverb tail present after 0.5 s');
assert.ok(tail.every(Number.isFinite), 'all samples finite');

// Delay echo lands at 250 ms.
x.kiin_set_input_param(0, PARAM_INDEX['input.reverbSend'], 0);
x.kiin_set_input_param(0, PARAM_INDEX['input.delaySend'], 1);
x.kiin_set_param(PARAM_INDEX['delay.timeL'], 250);
x.kiin_set_param(PARAM_INDEX['delay.timeR'], 250);
x.kiin_set_param(PARAM_INDEX['delay.level'], 1);
render(0.3, () => 0);
const echo = render(0.6, (i) => (i === 0 ? 0.5 : 0));
let at = 0;
for (let i = 100; i < echo.length; i++) if (Math.abs(echo[i]) > Math.abs(echo[at || 100])) at = i;
assert.ok(Math.abs(at / fs0 - 0.25) < 0.002, `echo at ${(at / fs0 * 1000).toFixed(1)} ms`);

// Re-init at another rate keeps working (up to 96 kHz).
x.kiin_init(96000);
x.kiin_process(128);
console.log('wasm tests passed');
