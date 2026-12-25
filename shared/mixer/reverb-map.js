// Shared mapping from an app's stored reverb settings to engine parameters.
// Both apps store { reverbType: 'hall' | 'room' | 'plate', reverbDecay (s), reverbPreset (name or '') }.
import { REVERB_PRESETS, presetValues } from './presets.js?v=28e7b81';

export const REVERB_TYPES = ['hall', 'room', 'plate'];
export const reverbModeIndex = (type) => Math.max(0, REVERB_TYPES.indexOf(type));
export const presetsFor = (type) => REVERB_PRESETS.filter((p) => p.mode === reverbModeIndex(type));

// Settings a preset writes into the app's own fields (decay is clamped to the app's 0.1-5 s range).
export function presetSettings(name) {
  const preset = REVERB_PRESETS.find((p) => p.name === name);
  if (!preset) return null;
  const decay = preset.values['reverb.decay'] ?? 2.5;
  return { reverbType: REVERB_TYPES[preset.mode], reverbDecay: Math.min(5, Math.max(0.1, Math.round(decay * 10) / 10)), reverbPreset: preset.name };
}

// Engine parameters for the reverb. The preset supplies size, damping, predelay etc.; the stored type and decay win.
export function reverbEngineParams({ reverbType = 'room', reverbDecay = 1.5, reverbPreset = '' } = {}) {
  const mode = reverbModeIndex(reverbType);
  const preset = REVERB_PRESETS.find((p) => p.name === reverbPreset && p.mode === mode);
  const params = {};
  if (preset) for (const [id, value] of Object.entries(preset.values)) if (id !== 'reverb.level') params[id] = value;
  params['reverb.mode'] = mode;
  params['reverb.decay'] = reverbDecay;
  return params;
}
