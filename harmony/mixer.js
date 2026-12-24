// Harmony's effects now come from the shared KIIN engine (the same reverb and delay as Rhythm, edited in KIIN / Mix).
// Voices feed `input`. Until the engine is ready, or if it cannot load, `input` plays straight to the master (dry, no effects).
import { DEFAULT_EFFECTS } from './core.js?v=34765cb';

// Engine inputs: 0 = reverb return, 1 = delay return, 2 = the dry mix.
const REVERB_INPUT = 0, DELAY_INPUT = 1, DRY_INPUT = 2;
const SEND_INPUTS = [
  [REVERB_INPUT, 'input.dry', 0], [REVERB_INPUT, 'input.reverbSend', 1],
  [DELAY_INPUT, 'input.dry', 0], [DELAY_INPUT, 'input.delaySend', 1],
];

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
  let settings = { ...DEFAULT_EFFECTS, ...initial }, engine = null, loading = null, closed = false;
  const input = context.createGain();
  input.connect(destination);
  const api = {
    input,
    get ready() { return !!engine; },
    update(value) {
      settings = { ...DEFAULT_EFFECTS, ...value };
      engine?.setParams(engineParams(settings));
    },
    // The shared engine has no tail reset: notes stop at once, the reverb and delay tails ring out.
    clear() {},
    // Starts loading the engine; call after the context was resumed. Resolves true when effects are active.
    upgrade() {
      loading ||= (async () => {
        try {
          const createEngine = loadEngine || (await import('../shared/engine-web/client.js?v=34765cb')).createEngine;
          reverbParams = (await import('../shared/mixer/reverb-map.js?v=34765cb')).reverbEngineParams;
          const made = await createEngine(context, { params: engineParams(settings), inputParams: SEND_INPUTS });
          if (closed) { made.node.disconnect(); return false; }
          engine = made;
          engine.connect(destination);
          const dry = context.createGain(), reverbSend = context.createGain(), delaySend = context.createGain();
          engine.connectSource(dry, DRY_INPUT); engine.connectSource(reverbSend, REVERB_INPUT); engine.connectSource(delaySend, DELAY_INPUT);
          input.connect(dry); input.connect(reverbSend); input.connect(delaySend);
          input.disconnect(destination);
          return true;
        } catch { return false; }
      })();
      return loading;
    },
    destroy() { closed = true; engine?.node.disconnect(); },
  };
  return api;
}
