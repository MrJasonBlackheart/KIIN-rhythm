// Frozen copy of Harmony's original reverb/delay (removed from Harmony), kept only as the audition page's "today" comparison.
import { DEFAULT_EFFECTS, validateEffects } from '../harmony/core.js?v=180a41f';

const impulses = new WeakMap();
function roomImpulse(c) {
  if (impulses.has(c)) return impulses.get(c);
  const buffer = c.createBuffer(2, Math.ceil(c.sampleRate * 2.8), c.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let seed = 1931 + channel * 701;
    for (let i = Math.ceil(.018 * c.sampleRate); i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 0x100000000 * 2 - 1) * Math.exp(-3 * i / c.sampleRate) *
        .55 / Math.sqrt(c.sampleRate * .08);
    }
    data[Math.round((.031 + channel * .006) * c.sampleRate)] += .14;
    data[Math.round((.057 - channel * .004) * c.sampleRate)] += .09;
  }
  impulses.set(c, buffer);
  return buffer;
}

export function createEffects(c, destination, initial = DEFAULT_EFFECTS) {
  let settings = { ...validateEffects(initial) }, nodes = [], wetInput, wetOutput, reverbGain, tone, delayGain, delay, feedback;
  const input = c.createGain();
  input.connect(destination);
  const keep = node => { nodes.push(node); return node; };
  function build(resumeAt = c.currentTime) {
    wetInput = keep(c.createGain());
    wetInput.gain.value = resumeAt > c.currentTime ? 0 : 1;
    wetInput.gain.setValueAtTime(1, resumeAt);
    input.connect(wetInput);
    wetOutput = keep(c.createGain()); wetOutput.connect(destination);
    const convolver = keep(c.createConvolver());
    convolver.normalize = false; convolver.buffer = roomImpulse(c);
    tone = keep(c.createBiquadFilter()); tone.type = 'lowpass'; tone.Q.value = .7;
    reverbGain = keep(c.createGain());
    wetInput.connect(convolver).connect(tone).connect(reverbGain).connect(wetOutput);
    delay = keep(c.createDelay(1.05));
    const highpass = keep(c.createBiquadFilter()), damping = keep(c.createBiquadFilter());
    highpass.type = 'highpass'; highpass.frequency.value = 120; highpass.Q.value = .7;
    damping.type = 'lowpass'; damping.frequency.value = 4500; damping.Q.value = .7;
    feedback = keep(c.createGain()); delayGain = keep(c.createGain());
    wetInput.connect(delay).connect(highpass).connect(damping);
    damping.connect(feedback).connect(delay);
    damping.connect(delayGain).connect(wetOutput);
    reverbGain.gain.value = settings.reverbAmount * .65;
    tone.frequency.value = settings.reverbTone;
    delayGain.gain.value = settings.delayAmount * .5;
    delay.delayTime.value = settings.delayTime; feedback.gain.value = settings.delayFeedback;
  }
  build();
  return {
    input,
    update(value) {
      settings = { ...validateEffects(value) };
      for (const [param, target] of [[reverbGain.gain, settings.reverbAmount * .65], [tone.frequency, settings.reverbTone],
        [delayGain.gain, settings.delayAmount * .5], [feedback.gain, settings.delayFeedback]]) {
        param.cancelAndHoldAtTime(c.currentTime);
        param.linearRampToValueAtTime(target, c.currentTime + .025);
      }
      delay.delayTime.setTargetAtTime(settings.delayTime, c.currentTime, .035);
    },
    clear() {
      input.disconnect(wetInput);
      wetOutput.gain.cancelAndHoldAtTime(c.currentTime);
      wetOutput.gain.linearRampToValueAtTime(0, c.currentTime + .015);
      const retired = nodes;
      setTimeout(() => retired.forEach(node => node.disconnect()), 50);
      nodes = [];
      // Do not feed the short emergency voice fade into newly cleared effect buffers.
      build(c.currentTime + .05);
    },
  };
}
