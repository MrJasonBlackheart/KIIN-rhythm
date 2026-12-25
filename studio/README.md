# KIIN Studio

The suite page. Phase 1 contains only the engine pass-through test page: test tones, one per engine input, summed by the C++/WebAssembly engine, with a master gain, a meter, an extra-CPU-load slider and a silent offline self-test (engine output must equal a plain Web Audio sum).

Run locally from the repository root: `python3 -m http.server 4190 --bind 127.0.0.1`, then open `http://127.0.0.1:4190/KIIN-studio/`.

Public: `https://mrjasonblackheart.github.io/KIIN-rhythm/studio/`.

## Phase 2: reverb & delay audition

`audition.html` plays the same procedural dry sounds (drum hit, drum groove, chord stab, impulse, formant-synth vocal-like phrase; see `dry-sources.js`, nothing recorded) through the KIIN engine's Hall/Room/Plate reverb and delay and, unmodified, through Rhythm's room/plate/delay (`KIIN-rhythm/audio.js` `createEffects`) and Harmony's reverb/delay (`KIIN-harmony/effects.js`). Per-system trims let you level-match by ear. Nothing plays until a ▶ button is pressed. Tests: `node KIIN-studio/audition.test.mjs`.

Public: `https://mrjasonblackheart.github.io/KIIN-rhythm/studio/audition.html`.

## Suite page (Phase 5)

`index.html` + `suite.js` is the suite: a slim transport bar (Play, Stop, BPM), tabs Rhythm | Harmony | Mix, and Rhythm, Harmony and `mix.html` as same-origin frames. The page owns one AudioContext, one engine and the tempo, and exposes them as `window.__kiinHost` (`getContext`, `engineFor`, `takeStart`, `register`, `toggle`). Apps detect it through `suiteHost()` in their `mixer.js`; standalone they behave as before.

- Engine inputs: Rhythm 0-31, Harmony 32-63. Each app's sources pass a tap gain driven by that app's group control (fader x trim, mute, solo).
- Effects: the Rhythm project's effects are the suite effects; Harmony's are ignored in the suite. The engine output goes through Rhythm's master chain.
- Play prepares both apps, picks one start time 0.35 s ahead (`takeStart`) and starts both. Tabs never stop playback.
- Harmony's own compressor/soft clip are not used in the suite (only its 0.23 trim); panic cannot reset effect tails on the shared engine.
- The previous Phase 1 tones test page is `tones.html`.
- Test: `node tools/suite.test.mjs` (silent, never presses Play).
