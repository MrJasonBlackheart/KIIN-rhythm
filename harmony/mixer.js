// Harmony's effects now come from the shared KIIN engine (the same reverb and delay as Rhythm, edited in KIIN / Mix).
// Voices feed `input`. Until the engine is ready, or if it cannot load, `input` plays straight to the master (dry, no effects).
import { DEFAULT_EFFECTS } from './core.js?v=980d7b2';

// The suite page (KIIN-studio) owns one AudioContext and one engine and hosts this app in a frame.
export function suiteHost() {
  try { return window.parent !== window ? window.parent.__kiinHost || null : null; } catch { return null; }
}

// Every track strip is one engine input (a 16-track project uses 17 of the 64): dry + reverb send + delay send.
const NEUTRAL_STRIP = { pan: 0, reverbSend: 1, delaySend: 1 };
export const stripKey = (track) => track.uuid || track.id;
export function stripSettings(track = {}) {
  const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  return { pan: num(track.pan, -1, 1, 0), reverbSend: num(track.reverbSend, 0, 1, 1), delaySend: num(track.delaySend, 0, 1, 1) };
}

let reverbParams = (e) => ({ 'reverb.mode': e.reverbType === 'plate' ? 2 : e.reverbType === 'hall' ? 0 : 1, 'reverb.decay': e.reverbDecay });

export function engineParams(settings = DEFAULT_EFFECTS) {
  const e = { ...DEFAULT_EFFECTS, ...settings };
  return {
    ...reverbParams(e),
    'reverb.inputLowPass': Math.min(20000, Math.max(1000, e.reverbTone)),
    'reverb.level': e.reverbAmount * 0.65,
    'delay.timeL': e.delayTime * 1000,
    'delay.timeR': e.delayTime * 1000,
    'delay.feedback': e.delayFeedback,
    'delay.highPass': 120,
    'delay.lowPass': 4500,
    'delay.level': e.delayAmount * 0.5,
  };
}

export function createMixer(context, destination, initial = DEFAULT_EFFECTS, { loadEngine } = {}) {
  let settings = { ...DEFAULT_EFFECTS, ...initial }, engine = null, loading = null, closed = false, clearing = null;
  const strips = new Map();
  const wire = (strip) => {
    strip.pan.disconnect();
    if (!engine) { strip.pan.connect(destination); return; }
    engine.connectSource(strip.pan, strip.index);
    engine.setInputParam(strip.index, 'input.reverbSend', strip.values.reverbSend);
    engine.setInputParam(strip.index, 'input.delaySend', strip.values.delaySend);
  };
  const applyStrip = (strip, values, immediate) => {
    strip.values = { ...NEUTRAL_STRIP, ...values };
    const at = context.currentTime;
    if (immediate) strip.panner.pan.setValueAtTime(strip.values.pan, at); else strip.panner.pan.setTargetAtTime(strip.values.pan, at, .012);
    engine?.setInputParam(strip.index, 'input.reverbSend', strip.values.reverbSend);
    engine?.setInputParam(strip.index, 'input.delaySend', strip.values.delaySend);
  };
  const makeStrip = (key, values) => {
    let index = 0;
    const used = new Set([...strips.values()].map(s => s.index));
    while (used.has(index)) index++;
    // Stereo in, centred: a stereo signal passes through unchanged and a mono one is duplicated, exactly as before.
    const input = context.createGain();
    input.channelCount = 2; input.channelCountMode = 'explicit'; input.channelInterpretation = 'speakers';
    const panner = context.createStereoPanner();
    panner.channelCount = 2; panner.channelCountMode = 'explicit';
    input.connect(panner);
    const strip = { key, index, input, panner, pan: panner, values: { ...NEUTRAL_STRIP } };
    strips.set(key, strip);
    applyStrip(strip, values, true);
    wire(strip);
    return strip;
  };
  const api = {
    get ready() { return !!engine; },
    get stripCount() { return strips.size; },
    // The strip for a track: created on first use, pan and sends applied from the track's stored (optional) fields.
    strip(track) {
      const key = typeof track === 'string' ? track : stripKey(track);
      const values = typeof track === 'string' ? undefined : stripSettings(track);
      const existing = strips.get(key);
      if (existing) { if (values) applyStrip(existing, values); return existing.input; }
      return makeStrip(key, values).input;
    },
    setStrip(track) { const s = strips.get(stripKey(track)); if (s) applyStrip(s, stripSettings(track)); },
    removeStrip(track) {
      const key = typeof track === 'string' ? track : stripKey(track);
      const s = strips.get(key);
      if (!s) return;
      strips.delete(key);
      if (engine) engine.disconnectSource(s.pan, s.index);
      s.input.disconnect(); s.pan.disconnect();
    },
    update(value) {
      settings = { ...DEFAULT_EFFECTS, ...value };
      engine?.setParams(engineParams(settings));
    },
    // The engine has no tail reset, so panic swaps in a fresh engine: the old one fades out (~40 ms) with its tails.
    clear() {
      if (!engine || clearing) return clearing || Promise.resolve(false);
      clearing = (async () => {
        try {
          const old = engine, oldOut = outs.get(old);
          const made = await build();
          if (closed || engine !== old) { made?.node.disconnect(); return false; }
          engine = made;
          for (const strip of strips.values()) { try { old.disconnectSource(strip.pan, strip.index); } catch {} wire(strip); }
          const at = context.currentTime;
          oldOut.gain.setValueAtTime(1, at); oldOut.gain.linearRampToValueAtTime(0, at + .04);
          setTimeout(() => { old.node.disconnect(); oldOut.disconnect(); }, 400);
          return true;
        } catch { return false; } finally { clearing = null; }
      })();
      return clearing;
    },
    // Starts loading the engine; call after the context was resumed. Resolves true when effects are active.
    upgrade() {
      loading ||= (async () => {
        try {
          const made = await build();
          if (closed) { made.node.disconnect(); return false; }
          engine = made;
          for (const strip of strips.values()) wire(strip);
          return true;
        } catch { return false; }
      })();
      return loading;
    },
    destroy() { closed = true; engine?.node.disconnect(); },
  };
  const outs = new Map();
  async function build() {
    const host = suiteHost();
    const createEngine = loadEngine || (host && context === host.context ? (ctx, options) => host.engineFor('harmony', options) : (await import('../shared/engine-web/client.js?v=980d7b2')).createEngine);
    reverbParams = (await import('../shared/mixer/reverb-map.js?v=980d7b2')).reverbEngineParams;
    const made = await createEngine(context, { params: engineParams(settings) });
    const out = context.createGain();
    made.node.connect(out); out.connect(destination);
    outs.set(made, out);
    return made;
  }
  // Legacy single input for callers that have no track: a neutral strip.
  Object.defineProperty(api, 'input', { get() { return api.strip('__default'); } });
  return api;
}
