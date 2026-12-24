# Bloom · chord playground

A dependency-free, browser-based chord instrument prototype. Start with one track,
add up to 16, play generated chords, and record/edit independent loops of 1–16 bars.
No backend, account, samples, external fonts or network dependencies.

The original Bloom interface uses an off-white instrument panel, compact
monospaced legends, functional orange/blue accents, square faders and a continuous
modular grid. Broad industrial-design references were the official
[OP–1 field](https://teenage.engineering/products/op-1),
[OP–XY](https://teenage.engineering/products/op-xy) and
[EP–133](https://teenage.engineering/products/ep-133) pages. No Teenage Engineering
logos, product layouts, fonts or graphic assets are used; Bloom is unaffiliated.
The visual treatment does not change musical behavior, key bindings or project data.

## Run

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open http://127.0.0.1:4173 and hold a root or press **Play** to start audio automatically. Use a current desktop browser;
Chrome/Edge is recommended for external MIDI. Python only serves static files.
If Node is installed, `npm start`, `npm test` and `npm run check` are also available.
The same tests can run in a browser console:

```js
await (await import('./tests/core.test.js')).runTests()
```

For browser integration checks, use a disposable fresh session: the tests edit its
project and play short sounds. Run
`await (await import('./tests/browser.test.js')).runBrowserTests()`.
`runSixteenBarTest()` in that module also exercises a real-clock 16-bar recording
at 240 BPM (about 17 seconds). Browser automation callers with short timeouts can
start the promise, store its result and read it after it completes.

## Play and record

- Hold any of the twelve roots with pointers, multiple touches, or
  **A W S E D F T G Y H U J**. Click chord/color buttons to latch, or hold while
  playing for temporary changes. Colors combine; chord inversions and bass are independent.
- Key mode builds diatonic triads in major or natural minor and disables
  non-scale roots. Explicit 6/♭7/maj7/9 colors may introduce out-of-key notes.
- Full chord, arpeggio, strum, rhythm and harp generate actual individual notes.
  Humaness varies timing and performance-event velocity.
- Select a track to play; **ARM** chooses its recording destination. Record captures
  one complete loop, after an optional four-beat count-in, or at the next
  armed-track boundary while playing. Overdub preserves existing notes.
  Recording stops automatically at the exact chosen bar boundary, playback continues.
- Draw in the piano roll. Drag a note to move, its right edge to resize,
  double-click/Delete to remove, or select and edit exact values below.
  Grid quantization applies to edits and non-humanized recorded notes. Humaness retains
  timing variation at 1/960-beat resolution. Notes ending beyond
  the loop are clipped at its end. Shrinking a loop trims notes.
- Space starts/stops, Escape or **Stop** stops all sound. Hidden/unfocused pages
  stop transport and held notes for safety.
- Play steps through the seven Harmony bank chords by default, one bar each.
  **Play bank** turns this off. The Harmony timeline sets the progression length
  from 1–16 bars, with individually timed chord clips and silent gaps.
  Empty chord tracks play exact bank voicings, enabled patterns use their own rhythm,
  and held melody/bass followers follow the same timed harmony. Recorded tracks
  play only their stored notes. An enabled Guide loop overrides the bank; a held
  root/bank overrides either. Live loop repeats the progression, or disable it for
  one complete pass. Record captures generated notes; playback alone writes none.
  Save/Open retains these settings. Legacy projects with notes, patterns or Guide
  playback default bank playback off; empty projects default on.
- Stop or leaving the page also cancels a pending audio/transport start. A browser
  that does not resume audio within four seconds shows recovery instructions;
  another intentional root/Play gesture can retry without resetting your project.
- The first root press enables/resumes audio and starts its note as soon as audio
  is ready, without waiting for the timer's next pass. Letting go or canceling
  before startup finishes cancels that press; it will not sound later.
  If a touch browser waits for finger-up to allow audio, tap Play before multi-touch holds.

### Computer keyboard

The small **Keys** button (or `/`) toggles nonblocking key labels directly on the
performance controls. It starts off; the bindings work with or without the map.
Bindings refer to physical QWERTY positions, including on other keyboard layouts.

| Keys | Action |
|---|---|
| A W S E D F T G Y H U J | Hold the twelve chromatic roots, C through B |
| Z / X / C / V | Hold major / minor / suspended / diminished |
| 1 / 2 / 3 / 4 | Hold 6 / minor seventh / major seventh / ninth; combine freely |
| [ / ] | Lower / raise the control labeled Octave (currently chord inversions) |
| − / = | Previous / next bass option, including No bass |
| 5 / 6 / 7 / 8 / 9 | Full chord / arp / strum / rhythm / harp |
| K | Toggle Key mode |
| O / P | Decrease / increase Humaness by 10% |
| B N M , . ; ' | Hold seven active-chord tones on a melody/bass follower track |
| Space / R / Escape | Play-pause / record / stop all sound |

Keyboard types/colors temporarily override or add to clicked settings; releasing
them restores those settings, even when roots remain held. Pointer/touch and
keyboard holds can combine. Auto-repeat does not retrigger notes or actions.
Releasing a key still stops its notes after focus moves to an input. Browser
modifier shortcuts and text/select editing are not intercepted. The piano roll
keeps its editing keys rather than playing chords; Space on a focused button
keeps its native activation behavior. Hardware key-rollover limits still apply.
Track, sound, MIDI, loop settings and note editing retain their normal controls;
they do not have instrument shortcuts.

The **Octave** label currently retains the original chord-inversion behavior:
it rearranges upper chord tones, not the entire chord by twelve semitones.

### Harmony, followers and track patterns

The seven **Harmony** pads hold saved exact-note chords. **Edit bank** selects a
slot, name, root and comma-separated MIDI pitches; **Use current chord** captures
the current voicing. Hold pads with mouse/touch or focused Enter/Space. Bank notes
are not rewritten by the chord-type, Color, Octave or bass controls.

The timeline below references those saved slots, including repeated chords.
Drag either edge to trim/extend a clip without overwriting neighbors. Drag its
body into a gap to move it, or onto another chord to reorder; reordering retains
all durations and the existing sequence of gaps. Grid snaps edits, Zoom enlarges
short clips, and the ruler/blank lane scrolls on touch. Changes apply on release;
Escape, pointer cancellation or blur cancels the preview. Undo retains the last
30 timeline edits. A shorter total length is rejected if it would cut any clip.
Select a clip for numeric start (zero-based beat), duration and chord editing,
Add/Delete and order arrows. Focused clip bodies move with left/right arrows
(Alt+arrows reorder); focused edges resize with arrows. Delete removes a focused
clip, and Ctrl/Cmd+Z inside the lane/editor undoes. Gaps silence automatic
patterns and held followers. Recorded notes and Guide loops retain precedence.

Old equal-duration banks migrate without timing changes: 7/14-beat loops keep
their exact legacy endpoint until **Use full bars** explicitly extends it.
Previously saved 28-bar banks are preserved as a marked legacy exception;
shorten/remove excess clips before selecting a new length within 1–16 bars.
All new timeline edits persist in browser autosave and JSON Save/Open.

Open **Melody & bass** and choose the selected track's role. Its seven pads or
**B N M , . ; '** follow the active chord, not the global scale: melody starts
around C4, bass two octaves below. **Follower octave** shifts this register;
unusually sparse chords lower the range if necessary to keep all seven positions
inside MIDI 0–127. The explicit root is included even in a rootless bank voicing.
On follower tracks, root/bank pads change harmony without adding chord audio.
All tracks share the last-held harmony but retain their own sound and MIDI channel.
Releasing the newest root/bank restores another held chord; otherwise the last
live chord remains latched.

Enable **Guide loop** before recording to capture harmonic control changes
separately from rendered MIDI notes. When no live root/bank is held, transport
follows this saved guide. It has its own 1–16-bar length; existing guide overdubs
must match the armed track's length. Shortening never silently discards changes:
use **Clear guide** to start over. Clearing harmony leaves recorded notes intact.

Each track's collapsed **Track pattern** contains 16 independent steps. Click to
cycle rest → normal velocity 76 → accent 116 → rest. Imported/custom project
velocities remain intact until that step is edited. Step length, Gate and Swing
change actual note onsets, durations and velocities. Empty tracks with a pattern
enabled generate during transport: chords play the guide voicing, bass plays its
root, melody cycles seven chord-tone positions. Held pads use their track pattern
instead of the global play style. Record captures generated notes individually,
including gate/swing timing at 1/960-beat resolution.

**Tracks containing notes play those notes as written**, without generating the
pattern a second time. Arm and record for another generated take; overdub adds it.
Pattern edits do not rewrite existing piano-roll notes. Manual holds temporarily
take over their track's automatic pattern. Old projects default to chord roles,
disabled patterns and disabled guide playback, retaining their original behavior.

Run `await (await import('./tests/keyboard.test.js')).runKeyboardTests()` in a
fresh disposable tab to check the bindings, mixed holds, release order, overlays,
editing guards and safety behavior. Like the browser tests, it edits test settings
and plays short sounds.

Each track has its own channel (1–16), internal/MIDI/both route, sound, loop length
and mute state. **Connect MIDI** requests permission only when clicked. Select a
device explicitly; an external-only track without an output is silent, not silently
rerouted. Same-channel overlapping MIDI notes are reference-counted. Stop/Escape
clears queued events and sends all-notes-off/all-sound-off on the selected output.
Those messages affect other users of that same output too.

**Changes save automatically in localStorage in this browser only.** **Save** in
the header requests a portable `bloom-project.json` download. **Open project** in
the sidebar restores that file, after validation. The file includes tracks, edited
notes, MIDI channels/routing, sounds, tempo and latched performance/loop/grid
settings, effects, chord bank, guide timeline and independent role/pattern settings.
It is a complete project, not audio or a Standard MIDI File (.mid).

Downloads are handled by your browser; the app reports a download request, not
confirmation of a file written to disk. Keep the downloaded file before clearing
browser storage. Save errors and browser-storage failures are shown explicitly.
Opening a project never restarts transport, held notes or a physical MIDI
connection. Original version-one files remain compatible; absent performance
settings use the original defaults. Temporary held chord/color changes and the
key-map overlay are not restored.

Effects live in **KIIN / Mix** (the Mix button, or `studio/mix.html` in another tab): the shared
engine's reverb (Hall/Room/Plate, presets, decay, amount, tone) and delay (amount, time, feedback) process the
combined internal sounds, not external MIDI. Settings are stored in the project (`effects`, with optional
`reverbType`, `reverbDecay`, `reverbPreset`) and in Save/Open; older files open with both effects off. If the
engine cannot load, Harmony plays dry (no legacy fallback). The old built-in convolver/delay chain was removed,
so the reverb/delay sound differs from earlier versions. Stop clears notes at once; effect tails ring out.
Harmony imports `../shared`, so serve the repository root (`python3 -m http.server`, open `/KIIN-harmony/`).
Humaness retains
  timing variation at 1/960-beat resolution. Notes ending beyond
  the loop are clipped at its end. Shrinking a loop trims notes.
- Space starts/stops, Escape or **Stop** stops all sound. Hidden/unfocused pages
  stop transport and held notes for safety.
- Play steps through the seven Harmony bank chords by default, one bar each.
  **Play bank** turns this off. The Harmony timeline sets the progression length
  from 1–16 bars, with individually timed chord clips and silent gaps.
  Empty chord tracks play exact bank voicings, enabled patterns use their own rhythm,
  and held melody/bass followers follow the same timed harmony. Recorded tracks
  play only their stored notes. An enabled Guide loop overrides the bank; a held
  root/bank overrides either. Live loop repeats the progression, or disable it for
  one complete pass. Record captures generated notes; playback alone writes none.
  Save/Open retains these settings. Legacy projects with notes, patterns or Guide
  playback default bank playback off; empty projects default on.
- Stop or leaving the page also cancels a pending audio/transport start. A browser
  that does not resume audio within four seconds shows recovery instructions;
  another intentional root/Play gesture can retry without resetting your project.
- The first root press enables/resumes audio and starts its note as soon as audio
  is ready, without waiting for the timer's next pass. Letting go or canceling
  before startup finishes cancels that press; it will not sound later.
  If a touch browser waits for finger-up to allow audio, tap Play before multi-touch holds.

### Computer keyboard

The small **Keys** button (or `/`) toggles nonblocking key labels directly on the
performance controls. It starts off; the bindings work with or without the map.
Bindings refer to physical QWERTY positions, including on other keyboard layouts.

| Keys | Action |
|---|---|
| A W S E D F T G Y H U J | Hold the twelve chromatic roots, C through B |
| Z / X / C / V | Hold major / minor / suspended / diminished |
| 1 / 2 / 3 / 4 | Hold 6 / minor seventh / major seventh / ninth; combine freely |
| [ / ] | Lower / raise the control labeled Octave (currently chord inversions) |
| − / = | Previous / next bass option, including No bass |
| 5 / 6 / 7 / 8 / 9 | Full chord / arp / strum / rhythm / harp |
| K | Toggle Key mode |
| O / P | Decrease / increase Humaness by 10% |
| B N M , . ; ' | Hold seven active-chord tones on a melody/bass follower track |
| Space / R / Escape | Play-pause / record / stop all sound |

Keyboard types/colors temporarily override or add to clicked settings; releasing
them restores those settings, even when roots remain held. Pointer/touch and
keyboard holds can combine. Auto-repeat does not retrigger notes or actions.
Releasing a key still stops its notes after focus moves to an input. Browser
modifier shortcuts and text/select editing are not intercepted. The piano roll
keeps its editing keys rather than playing chords; Space on a focused button
keeps its native activation behavior. Hardware key-rollover limits still apply.
Track, sound, MIDI, loop settings and note editing retain their normal controls;
they do not have instrument shortcuts.

The **Octave** label currently retains the original chord-inversion behavior:
it rearranges upper chord tones, not the entire chord by twelve semitones.

### Harmony, followers and track patterns

The seven **Harmony** pads hold saved exact-note chords. **Edit bank** selects a
slot, name, root and comma-separated MIDI pitches; **Use current chord** captures
the current voicing. Hold pads with mouse/touch or focused Enter/Space. Bank notes
are not rewritten by the chord-type, Color, Octave or bass controls.

The timeline below references those saved slots, including repeated chords.
Drag either edge to trim/extend a clip without overwriting neighbors. Drag its
body into a gap to move it, or onto another chord to reorder; reordering retains
all durations and the existing sequence of gaps. Grid snaps edits, Zoom enlarges
short clips, and the ruler/blank lane scrolls on touch. Changes apply on release;
Escape, pointer cancellation or blur cancels the preview. Undo retains the last
30 timeline edits. A shorter total length is rejected if it would cut any clip.
Select a clip for numeric start (zero-based beat), duration and chord editing,
Add/Delete and order arrows. Focused clip bodies move with left/right arrows
(Alt+arrows reorder); focused edges resize with arrows. Delete removes a focused
clip, and Ctrl/Cmd+Z inside the lane/editor undoes. Gaps silence automatic
patterns and held followers. Recorded notes and Guide loops retain precedence.

Old equal-duration banks migrate without timing changes: 7/14-beat loops keep
their exact legacy endpoint until **Use full bars** explicitly extends it.
Previously saved 28-bar banks are preserved as a marked legacy exception;
shorten/remove excess clips before selecting a new length within 1–16 bars.
All new timeline edits persist in browser autosave and JSON Save/Open.

Open **Melody & bass** and choose the selected track's role. Its seven pads or
**B N M , . ; '** follow the active chord, not the global scale: melody starts
around C4, bass two octaves below. **Follower octave** shifts this register;
unusually sparse chords lower the range if necessary to keep all seven positions
inside MIDI 0–127. The explicit root is included even in a rootless bank voicing.
On follower tracks, root/bank pads change harmony without adding chord audio.
All tracks share the last-held harmony but retain their own sound and MIDI channel.
Releasing the newest root/bank restores another held chord; otherwise the last
live chord remains latched.

Enable **Guide loop** before recording to capture harmonic control changes
separately from rendered MIDI notes. When no live root/bank is held, transport
follows this saved guide. It has its own 1–16-bar length; existing guide overdubs
must match the armed track's length. Shortening never silently discards changes:
use **Clear guide** to start over. Clearing harmony leaves recorded notes intact.

Each track's collapsed **Track pattern** contains 16 independent steps. Click to
cycle rest → normal velocity 76 → accent 116 → rest. Imported/custom project
velocities remain intact until that step is edited. Step length, Gate and Swing
change actual note onsets, durations and velocities. Empty tracks with a pattern
enabled generate during transport: chords play the guide voicing, bass plays its
root, melody cycles seven chord-tone positions. Held pads use their track pattern
instead of the global play style. Record captures generated notes individually,
including gate/swing timing at 1/960-beat resolution.

**Tracks containing notes play those notes as written**, without generating the
pattern a second time. Arm and record for another generated take; overdub adds it.
Pattern edits do not rewrite existing piano-roll notes. Manual holds temporarily
take over their track's automatic pattern. Old projects default to chord roles,
disabled patterns and disabled guide playback, retaining their original behavior.

Run `await (await import('./tests/keyboard.test.js')).runKeyboardTests()` in a
fresh disposable tab to check the bindings, mixed holds, release order, overlays,
editing guards and safety behavior. Like the browser tests, it edits test settings
and plays short sounds.

Each track has its own channel (1–16), internal/MIDI/both route, sound, loop length
and mute state. **Connect MIDI** requests permission only when clicked. Select a
device explicitly; an external-only track without an output is silent, not silently
rerouted. Same-channel overlapping MIDI notes are reference-counted. Stop/Escape
clears queued events and sends all-notes-off/all-sound-off on the selected output.
Those messages affect other users of that same output too.

**Changes save automatically in localStorage in this browser only.** **Save** in
the header requests a portable `bloom-project.json` download. **Open project** in
the sidebar restores that file, after validation. The file includes tracks, edited
notes, MIDI channels/routing, sounds, tempo and latched performance/loop/grid
settings, effects, chord bank, guide timeline and independent role/pattern settings.
It is a complete project, not audio or a Standard MIDI File (.mid).

Downloads are handled by your browser; the app reports a download request, not
confirmation of a file written to disk. Keep the downloaded file before clearing
browser storage. Save errors and browser-storage failures are shown explicitly.
Opening a project never restarts transport, held notes or a physical MIDI
connection. Original version-one files remain compatible; absent performance
settings use the original defaults. Temporary held chord/color changes and the
key-map overlay are not restored.

The **Effects** section processes the combined internal sounds: stereo-room
reverb (amount and tone) and filtered delay (amount, time and feedback). Each amount
at zero bypasses its wet signal without changing the dry sound. Feedback is
limited to 70%, and effects feed the existing output compressor/ceiling. Stop or
Escape clears buffered tails. Effects do not change MIDI notes or process external
instruments. Settings are included in Save/Open and browser autosave; older files
open with both effects off. Humaness retains the existing timing-variation behavior
and O/P shortcuts (the stored field remains `slop` for compatibility).

The engine-backed Harmony mixer is covered by `node tools/rhythm-mixer.test.mjs` (see the repository root).

Run `await (await import('./tests/project.test.js')).runProjectTests()` in a
disposable tab to check full-project file round trips, legacy files, invalid
imports and download/browser-storage errors. This replaces the tab's project.

### Standard MIDI files

**Export MIDI** downloads `bloom-notes.mid`: actual stored/edited notes, velocities,
durations, track names, individual channels, fixed tempo and loop-ending rests.
Muted and empty tracks are included so the file retains project structure. Record
generated parts first. Banks, procedural patterns, guide events, sounds and effects
are project data, not extra MIDI notes; use JSON Save for those.

**Import MIDI** previews without changing the project. Choose **Add tracks**,
explicit **Replace tracks**, or **Fill bank slots**. Bank extraction uses the first
seven distinct overlapping note groups, excluding percussion channel 10, with the
lowest pitch as an editable root. It preserves exact voicings and leaves later
slots unchanged when fewer than seven chords are found. More available chords
are reported. Dense layers above 16 simultaneous pitches cannot become a bank.

Note import supports standard format 0/1, PPQ timing, running status and sustain.
It preserves beat positions inside Bloom's 4/4 bars; a non-4/4 source is flagged.
Variable tempo requires a constant-tempo source for notes, but can still provide
bank chords. Choose whether to use the file's initial tempo (40–240 BPM) or keep
the project tempo. More than 16 resulting tracks, timelines beyond 64 beats
(including trailing rests), and more than 10,000 notes per track are refused
before applying, never silently trimmed. Split longer material in a DAW first.
Files are bounded at 16 MiB, 256 source chunks and 250,000 events. SMPTE timing,
format 2 and malformed/unclosed notes have explicit errors. Other controller,
program and instrument data are not imported as synth settings. Same-channel,
same-pitch overlapping note lifetimes use FIFO pairing, since MIDI 1 does not
identify individual voices.

Focused checks (fresh disposable browser tab, real activation gesture for live
musical checks):
```js
await (await import('./tests/music.test.js')).runMusicTests()
await (await import('./tests/midi-file.test.js')).runMidiFileTests()
await (await import('./tests/midi-ui.test.js')).runMidiUiTests()
```
The codec tests include independent hand-authored SMF fixtures. Independent
Python mido 1.3.3 reader/writer validation also checks tempo, channel, timing,
velocity and empty-track/trailing-rest interoperability.
References: [Standard MIDI File specification](https://midimusic.github.io/tech/midispec.html)
and [mido file documentation](https://mido.readthedocs.io/en/stable/files/midi.html).
No third-party MIDI content or parser code is bundled.

## Sound and timing

Sixteen original instrument designs replace the original shared two-oscillator
voice. They are intentionally dry: timbre comes from source structure, not reverb.

| Presets | Source and articulation |
|---|---|
| Felt piano / Grand illusion | Velocity-sensitive struck-string partials, pitch-dependent decay, inharmonicity, hammer noise and body resonance; dark felt versus brighter multi-string grand |
| Glass piano | Crystalline, slightly inharmonic struck partials with individual decay |
| Electric keys | Dynamic FM tines, short upper-partial attack, body fundamental and gentle tremolo |
| Cloud atlas / Velvet pad | Wide six-voice detuned ensemble with slow movement versus a tighter hollow pulse/triangle blend |
| Dew pluck | Fractional-delay Karplus–Strong string, initialized with a plucked displacement rather than a looping oscillator |
| Silk strings / Amber brass | Bowed harmonic ensemble with delayed independent vibrato versus breath attack, pitch settling and an opening resonant filter |
| Round / Rubber / Analog bass | Sine-led low end versus elastic inharmonic FM versus saw/pulse with a resonant filter envelope |
| Prism lead / Soft organ | Sync-style harmonic spectrum versus additive drawbars, key click and percussion |
| Orbit bell / Pulse arcade | Inharmonic FM plus independently decaying metal partials versus a band-limited narrow pulse |

Acoustic names describe **synthesized approximations**, not sampled acoustic
libraries. No downloaded/proprietary recordings or third-party preset assets are
used. "Premium" is a subjective listening judgment, not something a spectrum test
can establish. ADSR, brightness, resonance and width remain the small control set;
width changes instrument-appropriate stereo spread, detune or vibrato. Velocity
changes both loudness and the piano/tine spectrum. Controls affect new notes.
Output has calibrated per-instrument gain, a compressor and a bounded soft limiter;
start listening quietly.

Version-one projects remain readable. Untouched original factory patches refresh
to the new defaults; customized sound settings, notes and MIDI channels are retained.
Preset indices/categories are unchanged. Generated pluck buffers are cached in
memory only, with a 48-buffer limit per audio context.

Run `await (await import('./tests/sound.test.js')).runSoundTests()` in a browser to
render identical chords through the actual audio engine at 48 kHz. Checks compare
level-independent spectral/envelope differences, RMS balance, velocity timbre,
control response, headroom, release cleanup and a 16-track chord load.
Offline render speed does not guarantee glitch-free playback on every device.

The scheduler uses `AudioContext.currentTime` with a 25 ms pump and ~70–110 ms
lookahead; Web Audio and timestamped MIDI events share this clock. UI animation
does not determine note timing. Normal browser scheduling limits still apply;
background tabs stop rather than pretending to provide uninterrupted performance.
Tempo is fixed while transport runs. The meter is 4/4.

References consulted for the deliberately small sound-control set:
[Ableton Learning Synths](https://learningsynths.ableton.com/),
[Moog Synthesis 101](https://moogmusic-help.freshdesk.com/en/support/solutions/articles/69000866774-synthesis-101-an-introduction-to-subtractive-synthesis),
[Roland S-1 filter controls](https://static.roland.com/manuals/s-1_manual_v102/eng/87294861.html).
No source code or sound assets from those products are used.

## Structure and scope

`core.js` is pure musical logic, harmonic guides, follower/pattern generation, note editing, loop math, MIDI bytes and project
validation. It has no DOM, audio or device dependencies. `audio.js` adapts note
events to Web Audio and Web MIDI. `voices.js` owns the instrument-specific DSP,
context-local caches and complete source/node lifetimes. `midi-file.js` is the
bounded Standard MIDI File reader/writer. `app.js` connects
transport, recording and UI.
This separation supports a later native reimplementation; it is not native code
and does not implement AUv3, standalone iOS/iPadOS/macOS, or Logic plugin hosting.
Web MIDI on iPhone/iPad Safari is not promised. A user-configured macOS IAC bus
can connect desktop browser MIDI to a DAW; the app never changes system MIDI setup.

Automated tests cover chord colors/inversions/key mode, performance events,
track bounds, recording boundaries/wrapping, piano-roll CRUD, validation and
mock MIDI channel/lifetime behavior. Real external MIDI hardware and acoustic
quality require listening/device checks.
