# Drum styles: evidence and implementation

Research conducted December 16, 2026 for Bloom / Rhythm's eight-voice, 16-step sequencer. This is the verified handoff summary; the longer working notes contain superseded proposals and explicitly marked snippet-only leads.

## What was checked

Direct source reads covered professional production tutorials from Attack, Drumeo, Reason Studios and DNB Academy; two independent reggae teaching sites; and encyclopedic descriptions of backbeat, EDM, house, techno, trip hop, breakbeat and dub. Search-only snippets were not used as the foundation of the shipped recipes. Core characteristics were triangulated where sources permitted. The exact probabilities, velocity ranges and fill frequency are original musical choices, not measured genre statistics.

Each recipe generates original variations, not a copied recording, transcription or licensed sample. The supplied drum kits remain synthesized approximations.

## Findings and shipped choices

| Label | Supported musical characteristic | Actual generator interpretation |
|---|---|---|
| Backbeat | An accenting technique, usually snare on beats 2 and 4, used across many genres [1,2]. | Genre-neutral 2/4 snare skeleton, restrained kick, eighths or quarter hats, very sparse extra percussion. It is not described as a separate historical genre. |
| Rock | Beginner rock foundations combine kick on 1/3, snare on 2/4 and quarter/eighth-note hats. Fills mark transitions and may use snare/toms with growing intensity [2,3,4]. | Strong 1/3 kick and 2/4 snare; varying extra kicks, eighth hats; occasional fourth-bar half-bar snare/tom fills. No universal rock tempo is asserted. |
| Drum and Bass | Two-step-derived displaced kicks, 2/4 snare, fast eighth/sixteenth subdivision, low-velocity ghost snares and break variation [5,6,7]. Mid-170s is a common tempo context, with source ranges differing. | Kick on 1 and the “and” of 3; 2/4 snares; soft ghosts, alternating pickups and fourth-bar rolls. The chosen recipe is two-step-informed, not every jungle/DnB rhythm. |
| EDM | EDM is an umbrella including house, techno, DnB and other rhythms; there is no universal EDM drum grid [8,9]. | Explicitly a representative mainstream four-floor dance interpretation: quarter kicks, clap backbeat, offbeat hats, restrained fourth-bar snare builds. It does not purport to represent the entire umbrella. |
| Techno | Common four-floor foundation with offbeat open hats; rolling variants use sixteenth layers, ghost claps/kicks and tom movement [9,10,11]. | Four-floor kick, ghost pickups before later beats, sixteenth closed hats, offbeat opens, alternating quiet toms and ghost claps. |
| House | Typical four-floor kick and offbeat hats; claps and syncopated percussion, two-bar call/response, and varied groove [12,13,14]. | Four-floor kick, 2/4 clap, offbeat hats, odd-sixteenth shaker texture and alternating rim response. Broader house forms may depart from this foundation. |
| Trip Hop | Slowed/bass-heavy hip-hop/breakbeat lineage [15]. Reason's tutorial contrasts full snare on beat 2 with side-stick on 4, uses sixteenth kick pickups, upbeat cymbals and loop-juggling turnarounds [16]. | Softer broken/downtempo texture, snare on 2 and rim on 4, sparse upbeat hats, kick pickups and occasional soft final-bar detail. The earlier weakly sourced half-time proposal was **not shipped**. |
| Dub | Dub is a studio remix/production practice, not a unique drum grid [17]. Reggae educators independently identify one-drop's empty first beat and kick/cross-stick on beat 3; steppers puts kick on all four beats [18,19]. | Reggae-derived one-drop or steppers with beat-3 rim, spacious hats and occasional percussion dropouts. Tape echo, bass/chord skank and dub mixing are not simulated, so drums alone cannot reproduce the full genre. |
| Hip Hop | Break/boom-bap examples use a backbeat, syncopated kicks, changing hat dynamics, ghost hits and two-bar turnarounds; hip hop includes many other rhythmic substyles [20,21,22]. | Strong 2/4 snare, syncopated kick candidates, varying eighth/sixteenth hat accents, ghosts and restrained two-bar clap clusters. Not a claim to cover trap, drill or all hip hop. |
| Free | Not a genre and no sourced rhythmic constraints are appropriate. | Any selected position in any voice can play or rest. No forced kick/snare anchors; broad velocity range; different internally chosen densities between generations. No new density control. |

Step positions are zero-based in code: 0/4/8/12 = beats 1/2/3/4; 2/6/10/14 = their “and” subdivisions. Step 7 is the “a” of beat 2, not its “and.”

## Timing, selection and reproducibility

- Styles never change tempo, kit, channel/routing, loop lengths, user swing or humanization.
- Generated starts are on the sixteenth grid. No hidden shuffle, delayed snare, flam, or timing jitter is added. Accents are generated velocities; the explicit humanization control still applies later.
- This app's existing swing delays offbeat **eighth-note regions**, classified by the nearest sixteenth. It is **not** MPC odd-sixteenth swing. Swing percentages in Reason/Attack tutorials are machine-specific context, not values copied into this app.
- Only retained selected cells are replaced, including note starts of any pitch or manual offset within that cell. Unselected notes and every parameter remain unchanged; controllers and other musical settings are untouched. Partial selection cannot impose a complete style on the rest of the beat.
- Full candidate bars share phrase decisions, with two-bar alternation and restrained fourth-bar details. The retained target mask is applied afterward. Free has no phrase anchors.
- Tests supply a seeded random function to verify reproducibility and variation. No new seed UI or claim of matching a specific commercial drummer is made.

## Source register

1. [Backbeat / Beat (music)](https://en.wikipedia.org/wiki/Backbeat) — technique/category definition; encyclopedic.
2. [Drumeo: Rock Drumming 101](https://www.drumeo.com/beat/rock-drumming-101/) — rock downbeat/backbeat, hats and dynamics; read directly.
3. [Drumeo: Common Rock Drum Fills](https://www.drumeo.com/beat/common-rock-drum-fills/) — phrase transition, builds, half-bar fills; read directly.
4. [ChangeYourStrings: Basic Rock Beat](https://www.changeyourstrings.com/lessons/drums/02-the-basic-rock-beat) — second teaching explanation of the core grid; read directly, but includes Drumeo material, so not entirely independent.
5. [DNB Academy: Drum and Bass Drum Patterns](https://app.dnbacademy.net/learn/drum-and-bass-drum-patterns) — two-step, ghosting and tempo context; read directly.
6. [Attack: Raw Drum & Bass](https://www.attackmagazine.com/technique/beat-dissected/raw-drum-bass/) — break programming and percussion layers; read directly.
7. [Drum and bass](https://en.wikipedia.org/wiki/Drum_and_bass) — rhythm/tempo/break variation context; encyclopedia text API read.
8. [Electronic dance music](https://en.wikipedia.org/wiki/Electronic_dance_music) — umbrella scope; encyclopedia text API read.
9. [Techno](https://en.wikipedia.org/wiki/Techno) — four-floor/offbeat-hat foundation and tempo context; encyclopedia text API read.
10. [Attack: Rolling Techno](https://www.attackmagazine.com/technique/beat-dissected/rolling-techno/) — ghost layers and two-bar rolling detail; read directly.
11. [Attack: Techno Like Dave Clarke](https://www.attackmagazine.com/technique/beat-dissected/how-to-program-techno-like-dave-clarke/) — sixteenth hats, open hats and shaker/clap roles; read directly.
12. [House music](https://en.wikipedia.org/wiki/House_music) — typical foundation and tempo context; encyclopedia text API read.
13. [Attack: Punchy House](https://www.attackmagazine.com/technique/beat-dissected/punchy-house/) — syncopation and bar-to-bar response; read directly.
14. [Attack: Chugging Tech-House](https://www.attackmagazine.com/technique/beat-dissected/chugging-tech-house/) — contrasting percussion roles; page read, but its numerical swing percentage was first seen in a snippet and is not used as an app value.
15. [Trip hop](https://en.wikipedia.org/wiki/Trip_hop) — downtempo/breakbeat lineage; encyclopedia text API read.
16. [Reason Studios: Trip Hop Drums](https://www.reasonstudios.com/news/post/trip-hop-drums-super-neat-beat-cheat-sheet) — manufacturer tutorial, differentiated backbeat and pickup/loop practices; read directly.
17. [Dub music](https://en.wikipedia.org/wiki/Dub_music) — remix/production scope and stripping/dropouts; encyclopedia text API read.
18. [DrumDesk: Reggae Drum Beat](https://www.drumdesk.net/styles/reggae-drum-beat/) — one-drop/steppers, space, hat articulation; read directly.
19. [Maurisson Music Hub: One Drop](https://musichub.maurisson.com/en/batterie/groove/one-drop/) — independent teaching source confirming empty beat 1, beat-3 emphasis and offbeat hats; read directly.
20. [Attack: Chillout, Raw Hip Hop](https://www.attackmagazine.com/technique/beat-dissected/chillout-beat-raw-strip-hop/) — layered hats, velocity, ghost hits and syncopation; read directly.
21. [Attack: Low End Theory](https://www.attackmagazine.com/technique/beat-dissected/low-end-theory/) — contrasting rigid/loose emphasis and two-bar turnaround; read directly.
22. [Hip-hop music](https://en.wikipedia.org/wiki/Hip_hop_music) — breadth and production history; encyclopedia text API read, not treated as a drum-grid authority.

## Evidence limits

There is no canonical, exhaustive drum pattern per genre and the probabilities here are not empirically calibrated. DnB sources give somewhat different ranges (roughly 160–185 BPM); house references differ between roughly 115–130 and 120–130. No authoritative numerical tempo range was established for rock, hip hop or trip hop; the implementation therefore applies none. Trip-hop's strongest direct programming evidence is one manufacturer tutorial, with encyclopedic lineage corroboration. Dub's drum-grid evidence comes from reggae education rather than a universal dub recipe. No musicologist or genre-specialist listening review has been performed. Sound on Sound/MusicRadar pages were not verified and are not cited as evidence. These limits prevent a claim of genre-complete or recording-authentic reproduction.
