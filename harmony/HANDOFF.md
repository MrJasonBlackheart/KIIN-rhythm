# Bloom: handoff to the next Copilot agent

This archive contains the complete working web prototype, not a proposal.
Source revision: `2bd6ec7a8cb9d75acecfca5ed678387359a6d797`.
The source worktree was clean when packaged. No Git history, credentials, machine
configuration, browser data or user compositions are included.

## Start here

Extract the ZIP, open its `KIIN-harmony` folder in Copilot, and read this file and
`README.md`. Preserve the working instrument and existing projects when refining it.

No dependency installation, build, account or backend is needed. All sound is
generated locally; the logo is inline SVG, with no external runtime assets.

From the extracted `KIIN-harmony` folder:

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open http://127.0.0.1:4173/ in a current desktop browser. Press Play or hold a
root to start audio. Start at a low listening volume. Serve over HTTP rather
than opening `index.html` as a file; ES modules require a suitable origin.
If the port is occupied, use `4184` in the command and URL instead.
Stop the server with Ctrl+C.

Python 3 is the only server requirement. With a modern Node.js installation
(Node 22 or newer recommended), these existing manifest commands also work:

```sh
npm start
npm test
npm run check
```

`npm start` still invokes Python. `npm test` runs the core tests; `npm run check`
checks source syntax. There are no npm dependencies or lockfile, and no
`npm install` step is necessary.

## Validate

In the running page's browser developer console:

```js
await (await import('./tests/core.test.js')).runTests()
await (await import('./tests/midi-file.test.js')).runMidiFileTests()
(await import('./tests/timeline.test.js')).runTimelineCoreTests()
```

Results contain `passed` booleans; inspect failures, not just promise completion.
For live/UI tests, use a fresh disposable browser profile, click/hold a root
once to activate audio, then run ONE suite per freshly loaded default project.
These tests change settings, replace projects and may play audio:

```js
await (await import('./tests/browser.test.js')).runBrowserTests()
await (await import('./tests/keyboard.test.js')).runKeyboardTests()
await (await import('./tests/music.test.js')).runMusicTests()
await (await import('./tests/timeline.test.js')).runTimelineTests()
await (await import('./tests/project.test.js')).runProjectTests()
await (await import('./tests/midi-ui.test.js')).runMidiUiTests()
```

The project suite returns `{ results, completeProject }`; other suites above
return arrays. Additional audio and full-length recording checks:

```js
await (await import('./tests/sound.test.js')).runSoundTests()
await (await import('./tests/browser.test.js')).runSixteenBarTest()
```

The last check is a real-clock 16-bar recording (about 17 seconds).
Previous implementation validation passed 135 core/timeline/music/UI/project/MIDI
groups, plus native mouse/touch, audio-output, 16-bar-wrap and responsive-layout
checks. Those reports and disposable automation profiles are deliberately not
part of this source archive. Physical MIDI hardware and acoustic realism are
not certified. At packaging, Node/npm were unavailable on the packaging machine;
the Python serving route and extracted file/dependency integrity were checked.

## Architecture

| File | Responsibility |
|---|---|
| `index.html`, `style.css` | Original Bloom instrument-panel interface, responsive layout and guide |
| `app.js` | DOM/pointer/keyboard handling, transport, recording, piano roll, timeline gestures, persistence and device UI |
| `core.js` | DOM-free musical logic, chord/follower/pattern generation, clip editing, loop math, project validation and migrations |
| `audio.js` | Web Audio/Web MIDI adapter, audio startup, scheduling and note lifetimes |
| `voices.js` | Sixteen original instrument synthesis designs, voice cleanup, master compressor/limiter |
| `mixer.js` | Routes voices through the shared KIIN engine (reverb/delay returns); dry bypass if it cannot load. Effects UI is in `../shared/mixer-ui` (KIIN / Mix) |
| `midi-file.js` | Bounded Standard MIDI File import/export |
| `tests/` | Core, browser, keyboard, music, timeline, project, MIDI and offline sound/effects checks |
| `package.json`, `README.md` | Optional command shortcuts and detailed operating/reference documentation |

Keep serializable musical/project logic separate from browser audio and device
routing. No sampled instruments, proprietary recordings, third-party presets or
runtime libraries are bundled.

## Implemented behavior worth preserving

- One default track, up to 16; independent channels 1-16, mute, sound and
  internal/external/both routing. External-only without a selected output is
  intentionally silent, never silently rerouted.
- Sixteen distinct synthesized sounds, ADSR/filter/width, working reverb/delay.
  Acoustic instrument names denote synthesized approximations.
- Twelve roots; major/minor/suspended/diminished holds; combinable 6/minor-7/
  major-7/9 colors, inversions, bass register, Key Mode, arp/strum/rhythm/harp and
  Humaness. The visible **Octave** control retains chord-inversion behavior.
- Keyboard map overlay via Keys or `/`. Root positions are
  `A W S E D F T G Y H U J`; qualities `Z X C V`; colors `1 2 3 4`;
  Space plays/pauses, R records, Escape stops. See README for the full map.
  Text/select/note editing and browser shortcuts must not trigger performance.
- Per-track 1-16-bar recording/overdub/count-in, actual generated-note capture,
  live loops, editable piano-roll notes, chord-following melody/bass and
  independent rhythm/accent/gate/swing patterns.
- Seven exact-voicing saved chord slots plus a 1-16-bar timed Harmony lane.
  Either clip edge resizes its own boundary. Body drops into gaps move clips;
  overlapping drops reorder while retaining durations and gap spacing.
  Grid, zoom/scroll, keyboard/numeric alternatives, Add/Delete and 30-edit Undo
  are implemented. Cancel/blur/Escape discards an unfinished drag; shortening
  refuses to cut existing material.

Play drives Harmony without requiring prior recording. Held harmony overrides
Guide loops, which override the timeline. Gaps are rests for automatic patterns
and held followers. Tracks containing recorded notes play those stored notes
without double-generating chords/patterns. Recording captures generated individual
notes; ordinary playback does not write notes. MIDI export uses stored notes:
record procedural performances first.

Timing uses `AudioContext.currentTime`, a 25 ms pump and approximately 110 ms
lookahead, not animation frames. Meter is 4/4; tempo is fixed during playback.
Audio starts on an intentional instrument/transport gesture; do not reintroduce
an Enable Audio button. Pending startup must not restart after Stop/blur.
Release, mute, route/channel changes, delete, disconnect, Stop/Escape and hidden
pages need complete note cleanup. Stop clears effect tails and sends MIDI
all-notes-off/all-sound-off on the selected output, potentially affecting other
clients of that output.

## Projects and compatibility

Browser autosave uses localStorage key `bloom-project-v1`, scoped to the origin
(changing host/port creates a different storage area). Header **Save** downloads
the complete version-1 JSON project; **Open project** restores it after validation.
User compositions are separate JSON Save downloads and are NOT in this ZIP.
Ask the user to provide those separately if needed; do not retrieve browser data.

Projects include tempo, tracks/notes/channels/routes/sounds, controls/effects,
seven bank voicings, Guide data, follower/pattern settings and progression clips.
Beats are quarter-note units; clip starts/durations use a minimum 0.25-beat grid.
The progression stores `enabled`, `bars`, and
`clips: [{ id, bank, start, duration }]`; `bank` references slots 0-6.
Overlaps, out-of-bounds clips and invalid imports are rejected.

Legacy data gains compatible defaults via `upgradeMusic`; untouched old factory
patches refresh without overwriting custom settings. Earlier
`progression: { enabled, beats }` migrates without changing timing. Old 7/14-beat
loops retain `legacyLength` until explicitly extended with **Use full bars**.
Previously saved 28-bar progressions remain a marked legacy exception; excess
clips must be shortened/deleted before choosing a new 1-16-bar length. Do not
silently crop, round or stretch these projects.

Standard MIDI import supports format 0/1 PPQ, running status and sustain, with a
preview before applying notes or filling chord-bank slots. Oversize, malformed,
variable-tempo note imports and unsupported timing have actionable validation;
see README for precise limits. MIDI files do not carry the full Bloom project.

## Scope and next-agent constraints

This is web-only. Standalone iOS/iPadOS/macOS and Logic-compatible AUv3 versions
are later goals, not implemented deliverables. Web MIDI needs supported secure
contexts (localhost or HTTPS), explicit permission and a selected output;
desktop Chrome/Edge is the primary external-MIDI route. iPhone/iPad Safari MIDI
is not promised. A user-configured macOS IAC bus can bridge to a DAW, but the
app must not change system MIDI configuration.

Preserve the compact original Bloom identity and current labels (Perform,
Humaness, Color, Sequencer). Its visual references are not an affiliation or a
copy of another company's product. No PR or redesign is implied by this transfer.
The repository contains no separate LICENSE file; this package does not add one.

## Track strips (Phase 4)
- Each track has an optional `uuid`, `pan` (-1..1), `reverbSend` and `delaySend` (0..1); missing values are neutral (centre, 0) and v1 projects load unchanged. Invalid values are rejected.
- `mixer.js`: every track strip is one shared-engine input (input gain, then StereoPanner, then engine). Dry stays identical to the direct path (null test in `tests/sound.test.js`).
- Panic: the engine has no tail reset, so `clear()` swaps in a fresh engine and fades the old one out.
- Tracks routed only to external MIDI show their strip sliders disabled with a note.
