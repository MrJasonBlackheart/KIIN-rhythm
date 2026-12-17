# Drum-kit sound and licensing evidence

Reviewed 2026-12-16. No third-party audio was downloaded or bundled. This is a bounded search, not a claim that no suitable licensed library exists.

## Decision

Use original procedural synthesis for all eight voices in all three kits. Preserve user uploads. Label the kits **inspired**, never authentic Roland recordings, ROM reproductions or calibrated circuit models. No sample account, remote loading or asset-license dependency is introduced.

## Strong architecture sources actually read

- [Roland TR-707](https://www.roland.com/us/products/rc_tr-707/), manufacturer product history, sections *Digital transition* and *The sound of vintage digital*: identifies 25 kHz playback, 8-bit/6-bit tones and non-decaying PCM followed by analog decay to avoid quantization noise in fading tails. Roland's own commercial recreation uses original ROM data; that is **not permission** for this app to copy it.
- [Roland TR-808](https://www.roland.com/us/products/rc_tr-808/), *A legend in the making*: identifies analog synthesis rather than sampled acoustic drums. Its instrument list distinguishes maracas, claves and other original voices from this app's simplified eight-row selection.
- [Roland TR-909](https://www.roland.com/us/products/rc_tr-909/), *Analog/digital hybrid*: identifies analog kick, snare, clap and toms, with sampled cymbals. This supports a hybrid sound-design approach, not the authenticity of our generated hat waveform.
- [Gordon Reid, Practical Snare Drum Synthesis, Sound on Sound, April 2002](https://www.soundonsound.com/techniques/practical-snare-drum-synthesis), full article text read: analyzes the 909's separately contoured tonal components and differently filtered/contoured noise paths, and compares the simpler 808 approach. The described 180/330 Hz region is an informative starting point, not calibration against hardware here.

## Additional technical references and limits

- [808 bass-drum analysis](https://www.baratatronix.com/blog/808-bd-synthesis): secondary circuit analysis of a bridged-T ringing body, short pitch excitation and subsequent low-frequency decay. Our roughly 51 Hz body, transient depth, decay and nonlinearities are original tuning decisions, not a circuit solution.
- [808 clap analysis](https://www.baratatronix.com/blog/cascadia-808-clap-synthesis): secondary analysis citing service-manual pages; filtered noise, rapid attack bursts and a separate diffuse tail. We derive original burst/envelope variations rather than copy recordings.
- [808 metallic-oscillator discussion](https://scsynth.org/t/tr808-cymbal-hardware-accurate-modeling/13607) and [secondary hat explanation](https://tonalux.org/blog/tr-808-hihat-inharmonic-oscillator-synthesis): six inharmonic square-like oscillators and filtering. Exact oscillator frequencies differ across accounts/trim settings; our finite odd-harmonic implementation is one approximation.
- [Werner et al., physically informed 808 bass-drum paper](https://www.academia.edu/7233584/A_Physically_Informed_Circuit_Bendable_Digital_Model_of_the_Roland_TR_808_Bass_Drum_Circuit) was located during research, not independently reproduced or used as a claim of model equivalence.
- Third-party ManualsLib guide/search snippets were consulted during discovery but are **not treated as independently read primary service manuals**. Earlier uncertainties about the 707 rate/bit depth are superseded by Roland's direct description above. Specific 909 hat bit depth/rate were not confirmed from a primary source in this pass.

## Sample redistribution review

Raw sample redistribution inside a web/native instrument requires more than permission to use a sound in a song.

| Candidate | Actual evidence | Decision |
|---|---|---|
| [Freesound menegass Electronic pack](https://freesound.org/people/menegass/packs/6377/) | Individual [clap](https://freesound.org/people/menegass/sounds/99834/), [closed hat](https://freesound.org/people/menegass/sounds/99835/) and [shaker](https://freesound.org/people/menegass/sounds/100008/) pages display [CC0](https://creativecommons.org/publicdomain/zero/1.0/), allowing commercial copying/distribution. The uploader describes emulations, not originals. | Not bundled: incomplete set, underlying provenance not established, login needed for downloads. Other sounds' individual licenses were not verified. CC0 is a usable grant for rights actually held by its contributor, not a guarantee of upstream provenance. |
| [geikha/tidal-drum-machines](https://github.com/geikha/tidal-drum-machines) | Inspected root listing/README showed no explicit sample license/provenance grant. | Not bundled; public availability is insufficient. No claim is made that the repository infringes anyone's rights. |
| [oramics/sampled](https://github.com/oramics/sampled) | Advertises open licenses, but a specific machine's sample-to-license/provenance chain was not established. | Unverified; not bundled. |
| [Weird TR-808, Internet Archive](https://archive.org/details/808_variations) | Displays [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); deliberately degraded recordings, with underlying source provenance not established in the inspected page. | Not bundled; incomplete fit and unresolved source provenance. |

No sample-provider license is attached to the generated kits because no provider audio is included. Attribution here acknowledges technical references, not endorsement or authorization from Roland.

## Implementation and evaluation boundaries

- 707: original damped/modal/noise material at 25 kHz, low-bit conversion before an amplitude-decay stage. It cannot reproduce the actual acoustic PCM ROM.
- 808: original ringing kick/toms, tonal/noise snare, burst clap and filtered metallic oscillator bank. Cached synthetic one-shots are not continuously running analog circuits.
- 909: original punchier analog-style bodies and reduced-rate/6-bit-style generated hats. The chosen 32 kHz/6-bit treatment is a creative approximation, not a verified hardware specification.
- Rim/tom/shaker tuning and per-voice levels are original approximations. Shaker/maracas is an extra/substitution, not an original 707/909 voice.
- A later closed hat chokes an open hat. Simultaneous hits prefer open to avoid doubled attacks; this is our documented policy, not a verified hardware priority rule. Canceling a future closing hit reverses its unsounded choke.
- Existing manual note durations remain authoritative. New default note gates allow longer kick/tom/open-hat tails.
- Rendering checks compare waveform shape, sustained kick body/pitch, timing/gates, headroom and choke cancellation. No human listening or side-by-side hardware/reference recording audition is claimed.
