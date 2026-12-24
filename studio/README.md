# KIIN Studio

The suite page. Phase 1 contains only the engine pass-through test page: test tones, one per engine input, summed by the C++/WebAssembly engine, with a master gain, a meter, an extra-CPU-load slider and a silent offline self-test (engine output must equal a plain Web Audio sum).

Run locally from the repository root: `python3 -m http.server 4190 --bind 127.0.0.1`, then open `http://127.0.0.1:4190/KIIN-studio/`.

Public: `https://mrjasonblackheart.github.io/KIIN-rhythm/studio/`.
