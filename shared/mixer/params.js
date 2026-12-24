// The one engine parameter list (spec section 5). Stable string IDs; the numeric
// index is the array position, so ONLY APPEND, never reorder or delete.
// `tools/gen-params.mjs` generates shared/engine/params_gen.h from this file.
//
// scope: 'master' | 'reverb' | 'delay' | 'input' (input params exist once per engine input).
// curve: how a UI should map a 0..1 control to the range ('linear' | 'log' | 'step').
// smooth: smoothing time in ms (0 = applied immediately, used for switches and enums).

const p = (id, scope, min, max, def, unit, curve, smooth) => ({ id, scope, min, max, def, unit, curve, smooth });

export const PARAMS = [
  p('master.gain', 'master', 0, 4, 1, 'x', 'linear', 20),

  p('reverb.mode', 'reverb', 0, 5, 0, 'enum', 'step', 0),
  p('reverb.decay', 'reverb', 0.1, 30, 2.5, 's', 'log', 40),
  p('reverb.size', 'reverb', 0, 1, 0.5, '', 'linear', 250),
  p('reverb.predelay', 'reverb', 0, 500, 20, 'ms', 'linear', 100),
  p('reverb.diffusion', 'reverb', 0, 1, 0.7, '', 'linear', 100),
  p('reverb.lowDecay', 'reverb', 0.25, 2, 1, 'x', 'linear', 40),
  p('reverb.highDecay', 'reverb', 0.1, 1, 0.5, 'x', 'linear', 40),
  p('reverb.lowCrossover', 'reverb', 80, 1000, 250, 'Hz', 'log', 40),
  p('reverb.highCrossover', 'reverb', 1000, 12000, 4000, 'Hz', 'log', 40),
  p('reverb.inputHighPass', 'reverb', 20, 2000, 80, 'Hz', 'log', 40),
  p('reverb.inputLowPass', 'reverb', 1000, 20000, 14000, 'Hz', 'log', 40),
  p('reverb.tone', 'reverb', -1, 1, 0, '', 'linear', 40),
  p('reverb.modDepth', 'reverb', 0, 1, 0.25, '', 'linear', 40),
  p('reverb.modRate', 'reverb', 0.05, 5, 0.5, 'Hz', 'log', 40),
  p('reverb.earlyLevel', 'reverb', 0, 1, 0.4, '', 'linear', 40),
  p('reverb.width', 'reverb', 0, 1.5, 1, '', 'linear', 40),
  p('reverb.freeze', 'reverb', 0, 1, 0, 'bool', 'step', 60),
  p('reverb.level', 'reverb', 0, 1.5, 0.5, 'x', 'linear', 20),

  p('delay.timeL', 'delay', 1, 4000, 375, 'ms', 'log', 0),
  p('delay.timeR', 'delay', 1, 4000, 375, 'ms', 'log', 0),
  p('delay.feedback', 'delay', 0, 1.1, 0.4, 'x', 'linear', 20),
  p('delay.pingPong', 'delay', 0, 1, 0, 'bool', 'step', 0),
  p('delay.highPass', 'delay', 20, 2000, 120, 'Hz', 'log', 40),
  p('delay.lowPass', 'delay', 200, 20000, 4500, 'Hz', 'log', 40),
  p('delay.resonance', 'delay', 0.5, 6, 0.7, 'Q', 'linear', 40),
  p('delay.drive', 'delay', 0, 1, 0, '', 'linear', 40),
  p('delay.wowDepth', 'delay', 0, 1, 0, '', 'linear', 40),
  p('delay.wowRate', 'delay', 0.1, 2, 0.6, 'Hz', 'log', 40),
  p('delay.timeMode', 'delay', 0, 1, 0, 'enum', 'step', 0), // 0 tape (pitch glides), 1 clean (crossfade)
  p('delay.level', 'delay', 0, 1.5, 0.5, 'x', 'linear', 20),
  p('delay.toReverb', 'delay', 0, 1, 0, '', 'linear', 20),

  p('input.level', 'input', 0, 4, 1, 'x', 'linear', 20),
  p('input.reverbSend', 'input', 0, 1, 0, '', 'linear', 20),
  p('input.delaySend', 'input', 0, 1, 0, '', 'linear', 20),
  p('input.dry', 'input', 0, 1, 1, '', 'linear', 20), // 0 = send-only input (sends still fed)
];

export const REVERB_MODES = ['Hall', 'Room', 'Plate', 'Vintage', 'Spring', 'Bloom'];
export const IMPLEMENTED_REVERB_MODES = [0, 1, 2];

export const PARAM_INDEX = Object.fromEntries(PARAMS.map((q, i) => [q.id, i]));
export const PARAM_COUNT = PARAMS.length;

// Delay sync: milliseconds for a note value at a tempo. kind: 'straight' | 'dotted' | 'triplet'.
// `division` is the denominator of a whole note (1 = whole, 4 = quarter, 8 = eighth ...).
export function noteMs(bpm, division, kind = 'straight') {
  const quarter = 60000 / bpm;
  const base = quarter * 4 / division;
  return kind === 'dotted' ? base * 1.5 : kind === 'triplet' ? base * 2 / 3 : base;
}
