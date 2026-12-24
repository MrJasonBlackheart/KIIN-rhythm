# shared

Code used by more than one app in the suite. Plain ES modules; nothing here needs a build step to run.

| Folder | Contents |
| --- | --- |
| `engine/` | C++17 DSP engine (no Web or Apple headers) and its native tests |
| `engine-web/` | AudioWorklet (`worklet.js`), JS client (`client.js`) and the committed `kiin-engine.wasm` |
| `mixer/` | Reserved for the parameter list, module contract, mixer state and UI (later phases) |

## Engine (Phase 1: pass-through)

64 stereo inputs are summed to a stereo master with a smoothed master gain and a peak/RMS meter. NaN and infinity are replaced by zero; denormals are flushed in software. No allocation after start-up.

```sh
shared/engine/build.sh test   # native build (clang++) and tests
shared/engine/build.sh wasm   # rebuild the .wasm; needs Emscripten 3.1.74 (emsdk install 3.1.74; the 3.1.74 emsdk tag works with Python 3.9)
```

The `.wasm` is committed, so `npm start` in an app never needs Emscripten. The build is reproducible: rebuilding with 3.1.74 gives the same SHA-256 (`ce3730d3...`).

### Host use

```js
import { createEngine } from '../shared/engine-web/client.js';
const engine = await createEngine(audioContext);     // 64 inputs, 1 stereo output
engine.connectSource(someNode, 3);                    // instrument -> input 3
engine.connect(audioContext.destination);             // only the host does this
engine.setMasterGain(0.8);
engine.onMeter((m) => { /* peakL, peakR, rmsL, rmsR, ~30 Hz */ });
```

The worklet and `.wasm` URLs are derived from the `?v=` on `client.js`'s own URL, so cache-busting needs no extra rewriting.

## Publishing

`node tools/publish.mjs --dest <public-clone> [--sha <short-sha>]` builds the public tree (Rhythm at the root, the suite in `studio/`, `shared/` beside them), adds `?v=<sha>` to every local module, script, link, image and CSS URL, re-points cross-tree imports, and fails if any local URL is left unversioned or unresolved. `node tools/publish.test.mjs` tests it.

## Effects (Phase 2)

- `mixer/params.js` is the single parameter list; `node tools/gen-params.mjs` regenerates `engine/params_gen.h` (`--check` verifies). Only append parameters.
- `mixer/presets.js`: original-named reverb (Hall/Room/Plate) and delay presets.
- C++: `engine/dsp.h`, `reverb_core.h` (FDN Hall/Room, Dattorro-style Plate), `reverb.h` (two cores, click-free mode switching), `delay_fx.h`, `engine.cpp`. `shared/engine/build.sh test` runs the native tests (`fx_test`: T60, echo density, decorrelation, clicks, 60 s extremes, CPU).
- JS: `node shared/mixer/params.test.mjs` and `node shared/engine-web/wasm.test.mjs` (loads the committed .wasm silently in Node).
- Reserved, not implemented: Vintage, Spring, Bloom reverb modes. Dub extras (ducking, throws) are Phase 6.

## KIIN / Mix UI (Phase 3b)

`mixer-ui/mix-ui.js` builds the effects panel for Rhythm and Harmony (`mountMix`, `createMixSheet`, `applyControl`); `mixer-ui/link.js` syncs a running app with a `studio/mix.html` tab; `mixer/reverb-map.js` maps type/preset/decay to engine params. Harmony's mapping lives in `KIIN-harmony/mixer.js`.
