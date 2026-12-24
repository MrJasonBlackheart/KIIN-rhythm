# KIIN Studio

The suite page. Phase 1 contains only the engine pass-through test page: test tones, one per engine input, summed by the C++/WebAssembly engine, with a master gain, a meter, an extra-CPU-load slider and a silent offline self-test (engine output must equal a plain Web Audio sum).

Run locally from the repository root: `python3 -m http.server 4190 --bind 127.0.0.1`, then open `http://127.0.0.1:4190/KIIN-studio/`.

Public: `https://mrjasonblackheart.github.io/KIIN-rhythm/studio/`.

## Phase 2: reverb & delay audition

`audition.html` plays the same procedural dry sounds (drum hit, drum groove, chord stab, impulse, formant-synth vocal-like phrase; see `dry-sources.js`, nothing recorded) through the KIIN engine's Hall/Room/Plate reverb and delay and, unmodified, through Rhythm's room/plate/delay (`KIIN-rhythm/audio.js` `createEffects`) and Harmony's reverb/delay (`KIIN-harmony/effects.js`). Per-system trims let you level-match by ear. Nothing plays until a ▶ button is pressed. Tests: `node KIIN-studio/audition.test.mjs`.

Public: `https://mrjasonblackheart.github.io/KIIN-rhythm/studio/audition.html`.
