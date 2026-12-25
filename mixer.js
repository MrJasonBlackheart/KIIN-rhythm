// Suite mixer for Rhythm: per-track strips feeding the shared KIIN engine (shared reverb and delay returns).
// The engine is optional. Rhythm served on its own has no ../shared, so loading fails and audio.js keeps its
// original per-track convolver/delay path. Live playback and offline export both build the graph here.
import { DEFAULT_EFFECTS, effectAmount } from './core.js?v=980d7b2';

// The suite page (KIIN-studio) owns one AudioContext and one engine and hosts this app in a frame.
export function suiteHost() {
  try { return window.parent !== window ? window.parent.__kiinHost || null : null; } catch { return null; }
}

// Engine inputs: 0 = reverb send bus, 1 = delay send bus, 2.. = one dry strip per track.
const REVERB_INPUT = 0, DELAY_INPUT = 1, FIRST_STRIP = 2;

// Rhythm's effect settings expressed as shared engine parameters. Returns stay at the old 0.5 output level.
// Loaded with the engine; until then (or without it) the plain mode/decay mapping applies.
let reverbParams = e => ({ 'reverb.mode': e.reverbType === 'plate' ? 2 : e.reverbType === 'hall' ? 0 : 1, 'reverb.decay': e.reverbDecay });

export function engineParams(settings = DEFAULT_EFFECTS) {
  const e = { ...DEFAULT_EFFECTS, ...settings };
  const ms = Math.min(4000, Math.max(1, e.delayTime * 1000));
  return {
    ...reverbParams(e),
    'reverb.level': 0.5,
    'delay.timeL': ms,
    'delay.timeR': ms,
    'delay.feedback': e.delayFeedback,
    'delay.highPass': 20,
    'delay.lowPass': Math.min(20000, Math.max(200, 20000 * 0.035 ** e.delayDark)),
    'delay.level': 0.5,
  };
}

const SEND_INPUTS = [
  [REVERB_INPUT, 'input.dry', 0], [REVERB_INPUT, 'input.reverbSend', 1],
  [DELAY_INPUT, 'input.dry', 0], [DELAY_INPUT, 'input.delaySend', 1],
];

// Resolves to an effects object compatible with triggerVoice, or null when the engine can't load.
export async function createMixerEffects(context, output, settings = DEFAULT_EFFECTS, { loadEngine } = {}) {
  let createEngine;
  try {
    const host = suiteHost();
    createEngine = loadEngine || (host && context === host.context ? (ctx, options) => host.engineFor('rhythm', options) : (await import('./shared/engine-web/client.js?v=980d7b2')).createEngine);
    reverbParams = (await import('./shared/mixer/reverb-map.js?v=980d7b2')).reverbEngineParams;
  } catch { return null; }
  let engine;
  try {
    engine = await createEngine(context, { params: engineParams(settings), inputParams: SEND_INPUTS });
  } catch { return null; }
  engine.connect(output);
  const reverbBus = context.createGain(), delayBus = context.createGain();
  engine.connectSource(reverbBus, REVERB_INPUT);
  engine.connectSource(delayBus, DELAY_INPUT);
  const strips = new Map();
  return {
    engine,
    // Dry path of a track. Tracks beyond the engine's inputs bypass it and play straight to the master.
    strip(track) {
      let strip = strips.get(track.id);
      if (!strip) {
        const index = FIRST_STRIP + strips.size;
        if (index >= engine.maxInputs) return null;
        strip = { gain: context.createGain(), index };
        strip.gain.gain.value = track.trim ?? 1;
        engine.connectSource(strip.gain, index);
        strips.set(track.id, strip);
      }
      return strip.gain;
    },
    // Per-note sends: each note's own amount (note override, else the track's, else automation) feeds the shared returns.
    connect(gain, track, note) {
      const sends = [];
      for (const [effect, bus] of [['reverb', reverbBus], ['delay', delayBus]]) {
        const amount = effectAmount(track, note, effect, note.time);
        if (!amount) continue;
        const send = context.createGain();
        send.gain.value = amount;
        gain.connect(send); send.connect(bus); sends.push(send);
      }
      return sends;
    },
    update(next) {
      engine.setParams(engineParams(next));
    },
    syncTracks(tracks) {
      for (const track of tracks) {
        const strip = strips.get(track.id);
        if (strip) strip.gain.gain.setTargetAtTime(track.trim ?? 1, context.currentTime, 0.01);
      }
    },
    // The shared reverb/delay keep ringing when a track is muted; only the per-voice sends stop.
    clearTrack() {},
    destroy() {
      for (const { gain } of strips.values()) gain.disconnect();
      reverbBus.disconnect(); delayBus.disconnect();
      engine.node.disconnect();
      strips.clear();
    },
  };
}
