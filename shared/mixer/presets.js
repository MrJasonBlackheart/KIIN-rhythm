// Original-named effect presets. Values are parameter ids from params.js; anything not listed keeps its default.
// Reverb modes: 0 Hall, 1 Room, 2 Plate.

export const REVERB_PRESETS = [
  { name: 'Velvet Hall', mode: 0, values: { 'reverb.decay': 3.2, 'reverb.size': 0.7, 'reverb.predelay': 28, 'reverb.highDecay': 0.45, 'reverb.modDepth': 0.3, 'reverb.level': 0.5 } },
  { name: 'Night Nave', mode: 0, values: { 'reverb.decay': 6.5, 'reverb.size': 0.9, 'reverb.predelay': 45, 'reverb.highDecay': 0.3, 'reverb.lowDecay': 1.2, 'reverb.modDepth': 0.4, 'reverb.level': 0.45 } },
  { name: 'Glass Atrium', mode: 0, values: { 'reverb.decay': 2.2, 'reverb.size': 0.5, 'reverb.predelay': 12, 'reverb.highDecay': 0.8, 'reverb.tone': 0.25, 'reverb.level': 0.5 } },
  { name: 'Wood Booth', mode: 1, values: { 'reverb.decay': 0.5, 'reverb.size': 0.25, 'reverb.predelay': 4, 'reverb.highDecay': 0.5, 'reverb.earlyLevel': 0.5, 'reverb.level': 0.5 } },
  { name: 'Brick Studio', mode: 1, values: { 'reverb.decay': 1.0, 'reverb.size': 0.5, 'reverb.predelay': 10, 'reverb.highDecay': 0.6, 'reverb.earlyLevel': 0.4, 'reverb.level': 0.5 } },
  { name: 'Stone Cellar', mode: 1, values: { 'reverb.decay': 1.9, 'reverb.size': 0.8, 'reverb.predelay': 16, 'reverb.highDecay': 0.35, 'reverb.lowDecay': 1.2, 'reverb.level': 0.45 } },
  { name: 'Silver Sheet', mode: 2, values: { 'reverb.decay': 2.0, 'reverb.size': 0.5, 'reverb.predelay': 8, 'reverb.highDecay': 0.9, 'reverb.tone': 0.2, 'reverb.level': 0.5 } },
  { name: 'Soft Foil', mode: 2, values: { 'reverb.decay': 1.2, 'reverb.size': 0.4, 'reverb.predelay': 0, 'reverb.highDecay': 0.55, 'reverb.tone': -0.2, 'reverb.level': 0.5 } },
  { name: 'Long Shimmer', mode: 2, values: { 'reverb.decay': 4.5, 'reverb.size': 0.7, 'reverb.predelay': 20, 'reverb.highDecay': 0.8, 'reverb.modDepth': 0.4, 'reverb.level': 0.45 } },
];

export const DELAY_PRESETS = [
  { name: 'Slap Back', values: { 'delay.timeL': 110, 'delay.timeR': 110, 'delay.feedback': 0.15, 'delay.lowPass': 6000, 'delay.level': 0.5 } },
  { name: 'Dotted Drift', values: { 'delay.timeL': 375, 'delay.timeR': 375, 'delay.feedback': 0.45, 'delay.lowPass': 4500, 'delay.wowDepth': 0.15, 'delay.level': 0.5 } },
  { name: 'Cross Talk', values: { 'delay.timeL': 300, 'delay.timeR': 300, 'delay.feedback': 0.5, 'delay.pingPong': 1, 'delay.lowPass': 5000, 'delay.level': 0.5 } },
  { name: 'Worn Tape', values: { 'delay.timeL': 420, 'delay.timeR': 420, 'delay.feedback': 0.6, 'delay.lowPass': 2600, 'delay.highPass': 200, 'delay.drive': 0.4, 'delay.wowDepth': 0.35, 'delay.level': 0.5 } },
];

// Default values for every reverb/delay parameter, applied before a preset so presets never inherit leftovers.
export function presetValues(preset, defaults) {
  const out = { ...defaults, ...preset.values };
  if ('mode' in preset) out['reverb.mode'] = preset.mode;
  return out;
}
