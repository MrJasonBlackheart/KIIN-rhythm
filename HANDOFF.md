# Bloom / Rhythm: agent handoff

## What this bundle is

A standalone, dependency-free browser drum machine. This is the complete
`drum-machine` app, not the separate Bloom app or the surrounding repository.
Source revision: `e1c74fabc60f95b64fd2a1dcc2dc0a275d06e069`.
The source working tree was clean when packaged on 2026-12-17.
No implementation changes were made for this transfer.

## Run

Extract the ZIP, open a terminal in its parent directory, then run:

```sh
cd KIIN-rhythm
python3 -m http.server 4180 --bind 127.0.0.1   # run from the REPO ROOT; open /KIIN-rhythm/ (needs ../shared)
```

Open <http://127.0.0.1:4180/> in a current browser with Web Audio.
If 4180 is occupied, substitute a free port in both the command and URL.
Press Play to unlock sound; Space toggles transport outside editable controls.
Use HTTP/localhost, not a `file://` URL: this app uses ES modules.
No dependency installation, build, account, CDN or sample download is needed.
`npm start` is an alternative launcher when Node/npm and Python 3 are installed.

## Restore the included rhythm

In the running app, choose **Open project**, then select
`user-project/current-drum-project.json` from this bundle.
This is a fresh, read-only export through the app's Save project operation,
including patterns, hidden bars, settings, MIDI bindings and any embedded custom
sounds. It is not automatically loaded by the application.
This snapshot contains 369 notes and no custom sound uploads.
No browser profile, cookies, permission database or other browser storage is
included. Device identifiers may need reassignment on another computer.
There is no autosave: use Save project before closing or reloading.

## Tests

The full dependency-free browser suite is at:
<http://127.0.0.1:4180/tests/>

It reports results on the page and in `window.testResults`. The last full
browser run for this exact source revision passed **455/455** checks.
Packaging verification separately extracts this ZIP and checks startup, local
assets, module references, archive CRC and file hashes.

With Node.js 20+ available, these commands run the existing core checks and
syntax checks from the app directory. No `npm install` is required:

```sh
npm test
npm run check
node --check midi-learn.js
node --check tests/interface.test.js
node --check tests/midi-learn.test.js
node --input-type=module -e "import {runMidiLearnTests} from './tests/midi-learn.test.js'; const r=runMidiLearnTests(); console.table(r); if(r.some(t=>!t.passed)) process.exitCode=1"
```

Node is not installed in the packaging environment, so Node commands were not
re-run there. Browser tests also cover DOM, audio and input mocks that the Node
core runner does not execute.

## Structure

| Files | Role |
|---|---|
| `index.html`, `style.css`, `app.js`, `randomize.svg` | Interface, editing, controls and interaction |
| `core.js`, `patterns.js` | Project validation, selection, timing and original style generators |
| `audio.js`, `kits.js` | Web Audio scheduling, synthetic sounds, uploads and effects |
| `midi.js`, `midi-learn.js` | MIDI output/cleanup and separate controller-input learning |
| `files.js` | Project downloads, MIDI encoding and WAV encoding |
| `tests/` | Core, browser UI, timing, MIDI learning and native/offline audio checks |
| `package.json` | Optional command shortcuts; no third-party dependencies or lockfile |
| `README.md` | Detailed current behavior, design decisions and source references |
| `research/` | Prior verified style summary and sound-design/licensing evidence |
| `user-project/current-drum-project.json` | Supported project export from the current preview |
| `PACKAGE-CONTENTS.json` | SHA-256 and size for each bundled file except the manifest itself |

Research notes are historical context, not a replacement specification.
The current README and code are authoritative; the README additionally covers
the later Boom Bap recipe. Unrelated chat/session logs and historical browser
debugging notes are not bundled.

## Current features and important invariants

- Mix/record (project version 7): per-track `volume` and global `master` (0-100, default 100, squared taper); live pads (`track:<id>:pad` MIDI bindings and a row button) with Rec overdub quantized to the grid; per-track `automation` for volume/reverb/delay (loop-beat points, linear, evaluated at note start; max 512 points) drawn as lines and cleared from the track popup; snapshot Undo/Redo (excludes selection, MIDI routing, export length).
- Eight percussion rows, independent 1-16-bar loops in 4/4, length locking,
  transport, 40-240 BPM, mute/solo and original 707/808/909-inspired kits.
- Styles including Boom Bap and Free, scoped randomization, velocity shading,
  retained selections, uploadable sounds, project save/open and WAV/MIDI exports.
- Real 1/4 through 1/64 grids, Snap/free movement, both resize edges and Tie.
  Blocks are bounded by actual pitched/gated/choked sound length, not effect tails.
- Swing/Humanize visibly use the same deterministic timing as playback/export;
  preserve stable note IDs, seed and stored manual positions.
- Track reverb/delay dials and shared effects. Optional saved note overrides
  remain independent; do not silently erase them. Both popup types omit effect
  amount sliders and avoid obscuring their source row/note.
- White pitch labels preserve velocity darkness and orange selection outlines.
- MIDI Learn overlays support 39 controls, absolute 7-bit CC and note triggers,
  raw input values, explicit unmap/relearn, reconnect and saved bindings.
  Arming never fires an action; action mappings use rising edges.
- Project format is version 6; versions 2-5 migrate without musical rewrites.
  Loading never requests MIDI permission or restores active Learn mode.
- Selection masks can retain finer resolution than the displayed grid.
  Randomization affects retained targets, or all active bars only when empty.
  Never replace notes outside that scope or delete hidden bars on loop shrink.

## Browser, native and licensing limits

- Web Audio needs a user gesture and a supported browser. Background throttling
  may interrupt timing; this is a web prototype, not a native audio engine.
- Web MIDI requires a compatible browser, explicit permission and real/virtual
  ports. The original embedded preview lacks Web MIDI; input behavior was tested
  with mocks, not physical hardware. Permissions and OS loopback drivers do not
  transfer. MIDI Out Channel selects a channel, not a port or external app.
- Relative encoders, SysEx, MIDI 2.0, MIDI recording, native iOS/AUv3 and a direct
  Bloom receiver/bridge are not implemented. WAV/MIDI file transfer is supported.
- Echo protection rejects matching recent output bytes from a matching port;
  arbitrarily renamed loopback routes cannot be identified reliably.
- Upload limits are 5 MiB / 30 seconds per sound; codec support varies.
  Project files are limited to 60 MiB. Dense live/export passages have explicit
  safety limits documented in the README.
- Bundled kits are original procedural approximations, not Roland ROM samples,
  authentic recordings or calibrated circuit emulations. No third-party sample
  library is bundled. Included user uploads, if any, retain their original
  ownership/licensing; this transfer grants no new redistribution rights.
- Deep Grit kit (`kits/deep_grit/`): real one-shot WAVs plus `kit.json` from the user's
  TripHopDrumPack (user-confirmed free to use). Loaded by `kits.js` (`loadKitSamples`, assets
  carry the module's `?v=` cache-buster), kit.json `gain_db` baked in, mapped
  kick/snare/clap/hat_c/hat_o/tom_lo/rim/shaker/crash_rev to our nine voices. Until loaded (or if
  fetch fails) a synthesized lo-fi Deep Grit voice set plays instead. Per-role kit pan is not
  applied (track pan owns it); hat choke uses the existing hat choke group. The two vinyl loops
  are for the vinyl effect.
- No explicit source LICENSE or NOTICE file was present in the app/repository.
  Do not assume an open-source or public-redistribution license.

The archive excludes Git/worktree metadata, other Bloom files, dependencies,
caches, build output, machine-specific paths, credentials and browser profiles.
- New sessions start blank with the 'Default' style (`createState(random, { blank: true })`); the dice on Default draws a Backbeat pattern while the menu stays on Default. Old projects keep their saved style and notes.

## Bar grid and toolbar polish

Per-row loop-length and view-bar menus were replaced by a 2 x 8 grid of `.bar-square` buttons (dark = in loop, outline = viewed, orange underline = playing). Click gray = extend loop to it; click dark = view; Cmd/Ctrl-click dark = truncate loop before it. Compose/Effects are segmented buttons (still role=tab). Play shows green only while playing; armed Record is orange. Undo/Redo/cog are borderless 44px buttons.

## Last-phase list

- Redesign Fills placement and UX. The Fills bar (`#fill-bar`, fill editor dialog, auto-fill) is hidden for now; its code, data and project fields are intact.

## Touch / iPad and native-port notes
- All interaction uses Pointer Events. `input.js` holds DOM-only gesture helpers (`onLongPress`, `onDoubleTap`, `unlockAudioOnFirstGesture`); `audio.js`/`core.js` have no DOM dependency, so a native port can reuse the scheduling/pattern model and replace `input.js` and `app.js` rendering.
- Long-press (500 ms) on a bar square = Cmd-click (shorten loop) or, in Select mode, Alt-click (view bar). Long-press on a note/cell opens the note editor; double-tap resets dials and track-popup sliders; pinch zooms the grid.
- CSS: `touch-action: manipulation` on controls (no double-tap zoom), `none` on dials and, in Select mode, on steps/notes/bar squares; coarse pointers get always-active 22px resize handles and 44px min-height controls; small buttons/bar squares have enlarged invisible hit areas.
- The first touch/click/key resumes the AudioContext. iOS note: the hardware silent switch still mutes Web Audio.
- Native port: replace Web Audio with AVAudioEngine/AudioKit using the same `eventsInRange` renderer, Core MIDI for clock/learn, and share the v9 project JSON format.

## Phase 4 effects (Deep Grit increment B/C)

- Samples in `kits/deep_grit/` are user-confirmed free to use.
- Effects live in `state.effects` (additive; older projects load neutral): `reverbType` room|plate, `delayDark`, `tapeSat`, `tapeWow`, `crush`, `vinyl` (0..1), `limiter` (bool). Global effects are MIDI-learnable, not automatable.
- Master chain (`createOutput` in audio.js): gain -> [tape sat] -> [wow] -> [crush] -> compressor -> [limiter + clip] -> out. Stages are wired only when active, so defaults equal the original chain. Offline render (WAV export) uses the same chain.
- Best-guess values to tune by ear: plate IR (12 ms pre-delay, bright), dub darkness range (20 kHz to ~700 Hz), saturation drive 1-4, wow depth (8 ms base, 3.5 ms at 0.55 Hz + 0.3 ms at 6.3 Hz), crush 16 to 5 bits (no sample-rate reduction), vinyl levels (crackle 1.0, hiss 0.55, x0.8, squared curve), limiter (-1.5 dB, ratio 20, clip 0.97), kit levels from the pack's gain_db.
- Pack `styles/trip_hop.json` patterns TH-01..06 (bpm, swing, every role's steps) are identical to `triphop.js`.

## Noise vs Vinyl (post-Phase 4)

- **Noise** (`effects.noise`) is the former hiss+crackle-loop effect (pack `vinyl_crackle_loop`/`vinyl_hiss_loop`). Projects saved while it was called `vinyl` migrate on load (`vinyl` -> `noise`, `vinyl` = 0, including MIDI bindings).
- **Vinyl** (`effects.vinyl`) plays `kits/deep_grit/vinyl_surface.wav`: 90 s, 22.05 kHz, 16-bit mono (~4 MB), generated by `tools/gen_vinyl_surface.py` (Poisson ticks/pops of varied size, clusters, rare scratches/thumps, very low hiss and rumble, seamless loop crossfade). Fetched lazily only when Vinyl > 0. Click density, sizes and levels are best guesses to tune by ear (edit the script and rerun; a user recording of the same name can replace it).
- Both layers only sound while playing (started at Play with a random loop offset, faded out at Stop). WAV export covers the full rendered length. Levels: Noise amount^2, Vinyl amount^1.5 (guesses).
- BPM box: value right-aligned, 16px gap before the BPM label.

## MIDI mapping fixes
- Learn overlays are now semi-transparent orange tints with dashed outlines (solid when mapped); mapping mode adds no text labels.
- Inputs are explicitly `open()`ed, listed by name in the MIDI status, and a live "Last message" line shows every non-clock message (CC, note on/off with velocity 0 = off, pitch bend, program change, pressure). Pitch bend/program change are shown as "not mappable". Clock/active sensing are ignored.
- Denied permission and unsupported browsers show a clear message. Safari has no Web MIDI; use Chrome, Edge or Opera on desktop. Verified with mock MIDI access only, not real hardware.

## iPad batch, dropdown alignment, stereo meter, loop bar
- Snap checkbox is a fixed 15px square (no 44px stretch); Lock gets the 44px touch height instead. Coarse-pointer rules also apply on `any-pointer: coarse` / `hover: none`, which keeps note resize handles always active on iPad (touch resize worked in emulation; real-iPad cause unconfirmed, so retest).
- Viewed bar ring is a `::before` pseudo-element (5px radius) because `.using-mouse :focus { outline: none }` removed the old outline. The playing underline sits below it (~2.5px gap); the grid row gap is 14px.
- Adding a bar copies the viewed bar (notes and controllers) into each new bar that is empty, for every affected track, as one undo step. With Lock on, viewing a bar views it on every track.
- All selects: 8px radius, custom chevron, 10px left / 32px right padding. Kit, Genre and Pattern select bottoms align with Play (margin hack depends on the 9px caption: 8px non-touch, 18px touch).
- Stereo meter: `createMeter` in audio.js taps the final `out` node (after limiter) with a splitter and two analysers; `meter.js` holds the model (-60..0 dB, instant attack, 1.4 dB/frame fall, 45-frame peak hold, red at >= -1 dB). Runs only while playing; offline export has none. Fall and hold values are guesses to tune by eye.
- Loop bar (`#loop-bar`, right of Lock): `planEvents`/`planSource` in core.js apply a playback plan of segments. Toggling or picking another bar while playing switches at the next bar line (after already scheduled audio); off resumes the sequence from the viewed bar. Per-track `editBar` is used (Lock on = all tracks). Session-only, not saved, not exported, no MIDI-learn (Lock has none).

## Dials, solo, loop icon
- Track dials are 53.2px (10% larger again, 8px padding above, names 15.4px, track row 131px; originally 48.4px) with captions below. Solo selected style equals Mute. Mute and Solo are exclusive: pressing one clears the other (also via MIDI-learn, since it clicks the same buttons); projects with both set load as soloed only. Undo restores whole consistent states.
- Loop icon traced from the reference: two chasing arcs with open arrowheads; 1.6 stroke off, 2.6 stroke plus a centre dot on.
- Transport row: Swing/Humanize/Volume labels and % values use the Kit label style (9px mono, muted, uppercase); their sliders (34px, 44px on touch) and the stereo meter are vertically centered on the Kit/Genre/Pattern dropdown line (test measures it). Track row height is now 118px; the dial caption sits below each 48.4px dial.
- Play/Record use a neumorphic style (raised gradient + soft light/dark shadows idle; inset shadows when pressed, playing green or armed orange). Shadow strengths are best-guess; tune in style.css (end of file).

## Sliders and Randomize placement
- All range sliders use a neumorphic style: inset groove, orange fill (`--fill`, set by a global input listener and a `value` setter hook so programmatic changes update it) and a light raised pill thumb with three grip lines (WebKit and Firefox). Volume's earlier black thumb now follows the reference (light thumb).
- Randomize moved from the transport row to `.groove-controls`, immediately left of Select.
- Slider grip lines removed; track 8px (+30%), thumb centred via margin-top -4px (WebKit) / automatic (Firefox). Output meter is sunken with an "Output" label (::before, decorative).
- Bar boxes: all states sunken; grey when idle, orange when selected, ink when in loop. Dial knobs (::before) are raised neumorphic, arc and pointer unchanged.
- Idle bar boxes: grey lightened 80% toward white (#f4f5f3→#f9f9f7), still sunken.
- Dial arc is 2px thicker (6.84px ring); pointer is the arc's unfilled grey (#c6ccbf).
- Idle bar boxes now use var(--paper), the same as the panel behind them, with sunken inset shadows.
- Swing, Humanize and Volume are now 44px neumorphic dials (`.dial-face` beside the real, invisible range input; vertical drag ~150px = full range, keyboard/MIDI-learn/undo unchanged). Meter is 132x44 (BPM box height), no Output label. Bar-box inset shadows -20%; button/select raised shadows -10%; Snap knob 16.2px in var(--paper).
- Track rows: dial gap 12.48px (+20%), Solo→lane gap 25.35px (+50%, lane untouched; dial row hangs 14.7px into that gap), bar-box column gap 6.84px (+2px, group stays right-aligned, BARS label follows).
- Transport dials show the value inside the knob with the caption below. Mute/Solo gap is 14px and the group's right edge equals the Delay dial's (`--dial-size`/`--dial-gap` drive both the sends row and the identity padding). Snap knob is 12.2px. `.transport` is 10% darker: --paper #f2f1e9 -> #dad9d2 and neutral control surfaces x0.9 (e.g. #fbfaf4->#e2e1dc, #e4e3da->#cdccc4); accents unchanged.
- Transport section is lightened to x0.95 of the page colours (--paper #e6e5dd, surfaces #eeede7/#d9d8d0/#e8e7e0, shadow base rgba(142,141,124)) with a subtle inset shadow. --dial-gap is 16.48px for the track dials and for Swing/Humanize/Volume. --edge-gap (32.48px) sets both the Delay/Solo-to-lane and lane-to-bar-box gaps; --left-col derives the left column and lane width. Meter bars are inset 11px.
- Transport Swing/Humanize/Volume dials now share the track dial size (53.2px, --dial-size), arc, knob, pointer, value and caption styling and --dial-gap. Kit/Genre/Pattern/Grid selects use 10px text; Kit/Genre/Pattern are 15% smaller (28.9px high, Kit 93.5px wide) and Grid matches the height (touch layouts keep 44px). Transport row is ~5px shorter (115 -> 110px at 1280).
- Fixed transport dial dragging (Swing/Humanize/Volume): the handler looked up the range input via previousElementSibling, which became the MIDI-map host after the mapping wrapper was added, so drags did nothing on touch and mouse. It now uses closest(label) input. Top row padding trimmed so .transport is ~99px at 1280 (was 110).

- Note drag fix: touch notes had `touch-action: manipulation` (browser pan fired `pointercancel`) and a bubbling `lostpointercapture` cancelled the drag when capture moved to `#tracks`. Now `pan-y` and the handlers only react when the event target is the surface. Mouse drag worked in headless Chrome; touch drag/edge resize verified with CDP touch emulation only (no real iPad).
- `.transport` is 80px at ≥1000px (dials unshrunk, centred on Play's mid line, captions in the bottom padding). Kit/Genre/Pattern/Grid selects are 26px so label stacks are flush with the BPM top; on coarse pointers they stay 44px (touch-target conflict, not flush).
- Touch double-tap on an existing bar removes it (same Cmd/Ctrl-click path: same guards/undo; not in select mode; doubletap on an empty bar just adds it).
- Shadows now share dial values: raised `-1px -1px 2px rgba(255,255,255,.95), 1.5px 1.5px 3px rgba(108,106,90,.5)` (Mute/Solo/Grid outside transport use the `rgba(120,118,100,.5)` track-dial variant); sunken (BPM, meter, pressed) `inset 1.5px 1.5px 3px rgba(108,106,90,.5), inset -1px -1px 2px rgba(255,255,255,.95)`.
- Transport dropdowns (Kit/Genre/Pattern/Grid) are 26px on touch too (user-approved; supersedes the 44px note). On iPad landscape they are flush with the BPM top and bottom-aligned with Play, transport stays 80px.
- Shadows 10% lighter: dark shadow alpha x0.9 (.5 -> .45) via --raise/--sink and the dial knobs, Mute/Solo, snap toggle; white highlights, offsets, blur and bar-box insets unchanged.

- Sticky grey boxes: hover rules wrapped in `@media (hover: hover)`, removed the coarse-only `.lock-toggle:hover` grey, `-webkit-tap-highlight-color: transparent` on everything. Snap "on" track and Swing/Humanize/Volume arcs are `var(--ink)` (#252a27). Meter 158.4px wide (+20%). Notes/handles are `touch-action: none` plus a non-passive `touchmove` preventDefault while a note gesture runs; a mostly-vertical touch drag now moves the note instead of aborting.

## Phase 3: mixer integration (shared engine)
- Project format is v10 (additive): tracks may carry `uuid` (generated at Save by `ensureTrackUuids`; legacy id stays for MIDI-learn and hat choke) and `trim` (0-2, default 1). v9 and older load with neutral values.
- `mixer.js` builds the engine-backed effects (`../shared/engine-web/client.js`, dynamic import; the publish step rewrites it with `?v=`). Engine inputs: 0 = reverb send bus, 1 = delay send bus (both `input.dry` 0), 2+ = one dry strip per track (gain = `trim`). Voices send through per-voice send gains (per-note overrides/automation preserved) into the shared buses; the engine feeds the unchanged `createOutput` master head. `DrumEngine.upgradeMixer` swaps it in at first Start; if the engine or wasm can't load (e.g. Rhythm served alone without `../shared`) the legacy per-track effects remain. Offline `render` uses the same builder (initial params via worklet `processorOptions`).
- Dry path is bit-exact vs legacy (null test, max diff 0). Reverb/delay character changed (shared Room/Plate/delay returns); muting no longer cuts a ringing tail; Stop keeps the engine so tails ring out. Noise/vinyl loop offsets are fixed, not random.
- Tests: `tests/mixer.html` via `tools/rhythm-mixer.test.mjs` (needs the repo root served; see the runner header).
- Native-port notes: the mixer needs only the engine's inputs with level/dry/sends, the reverb/delay returns and the master head; everything else (voices, panner, texture, createOutput chain) is Web Audio nodes listed in the Phase 0 audit.

## KIIN / Mix (Phase 3b)

- The Effects tab is gone. `app.js` dynamically imports `../shared/mixer-ui/mix-ui.js`, builds the Mix sheet (same element ids as the old controls, plus `#reverbPreset`) and wires the same handlers. If the import fails, hidden inert controls keep the app running.
- `studio/mix.html` is the same panel in a separate tab, linked live over BroadcastChannel (`shared/mixer-ui/link.js`). Effects stay stored per project (`state.effects`, with optional `reverbPreset`; `reverbType` may be `hall`).
- Rhythm-served-alone no longer works; serve the repo root. Git tag `pre-mix-effects-removal` marks the last build with the Effects tab.
- Native-port notes: the mixer UI is DOM-only; the engine (`shared/engine`) is C++17 and ports as-is; `mixer.js`/`reverb-map.js` hold the param mapping.

## Grid zoom-out overview
Zoom now goes below 1 (min 1/longest loop). Below 1 the lanes show a read-only overview of every bar (`.zoomed-out`, `renderOverview` in app.js); tapping a bar views it and returns to zoom 1. Edit at zoom >= 1.

## Patterns (project format v11)
- Four patterns per file; the `Pattern` boxes sit in the randomizer row (`.pattern-box`, styled as bar squares). The active pattern lives in `state.tracks`; other slots are in `state.patterns[i]` as per-track snapshots (bars, editBar, selection, notes, controllers, automation) keyed by track id. `state.pattern` is the active index. Everything else (tracks setup, sounds, effects, tempo, swing, fills) is project-wide.
- v10 and older load as pattern 1 with patterns 2-4 empty; v11 is additive. Undo snapshots include patterns.
- Switching: immediate when stopped; while playing `engine.queueSwitch` applies it exactly on the next loop boundary (longest loop), so nothing is cut mid-bar. Clicking the pending or active box cancels; stopping applies a pending switch.
- Rule from the owner: never add instructional text unless asked.

## Pattern clone, lock and randomize changes
- Long-press (500 ms, touch or mouse) a pattern box to open a "Clone to" popup (`openCloneMenu` in app.js) listing the other patterns; choosing one runs `clonePattern(state, from, to)` (core.js), overwriting the target. Undo covers it through the history fingerprint.
- `#randomize` and `#lock` are `hidden` in index.html (code, MIDI-learn targets and tests intact). To restore Randomize, remove its `hidden` attribute.
- Bars are always locked: opening a project calls `setLocked(next, true)` (aligns bars to the first track). `window.__keepProjectLock` is a test-only escape hatch.
- The pattern group is right-aligned to the grid edge by `alignPatterns()` (sets `--pattern-shift`); it stays left on wrapped (mobile) layouts.

## Suite hosting (Phase 5)
When framed by `KIIN-studio/index.html`, `suiteHost()` (mixer.js) returns the parent's `__kiinHost`: the AudioContext, shared engine (inputs 0-31), start time (`rewind`) and Play/tempo come from the host, `window.__kiinSuite` is registered, the Mix button is hidden and `#tempo` is read-only. Offline export is unaffected. Standalone behaviour is unchanged.
