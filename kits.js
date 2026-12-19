// Original sounds, not recordings from Roland ROMs. See README for architecture references.
const pcm = new Map();
const buffers = new WeakMap();
const tau = Math.PI * 2;
const lengths = {
  '707': [0.42, 0.34, 0.32, 0.10, 0.62, 0.58, 0.11, 0.16, 1.2],
  '808': [1.45, 0.50, 0.45, 0.10, 0.85, 1.0, 0.12, 0.13, 1.2],
  '909': [0.80, 0.50, 0.40, 0.14, 0.80, 0.72, 0.11, 0.18, 1.2],
};
const voices = ['kick', 'snare', 'clap', 'closed-hat', 'open-hat', 'low-tom', 'rim', 'shaker', 'rev-swell'];
const levels = [0.92, 0.62, 0.48, 0.24, 0.28, 0.68, 0.36, 0.20, 0.34];
const decay = (time, duration) => time < 0 ? 0 : Math.exp(-time / duration);

function filter(type, frequency, q, rate) {
  const omega = tau * frequency / rate, c = Math.cos(omega), alpha = Math.sin(omega) / (2 * q);
  const a0 = 1 + alpha, a1 = -2 * c / a0, a2 = (1 - alpha) / a0;
  const b = type === 'highpass' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    : type === 'lowpass' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [alpha, 0, -alpha];
  const [b0, b1, b2] = b.map(value => value / a0);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

function synthesize(kit, voice) {
  const index = voices.indexOf(voice);
  if (!lengths[kit] || index < 0) throw new Error(`Unknown drum sound: ${kit} / ${voice}`);
  const hat = voice === 'closed-hat' || voice === 'open-hat';
  // The PCM-like kits use original, reduced-rate/bit-depth material, never ROM dumps.
  const rate = kit === '707' ? 25000 : kit === '909' && hat ? 32000 : 48000;
  const data = new Float32Array(Math.ceil(lengths[kit][index] * rate));
  let seed = [...`${kit}:${hat ? 'hats' : voice}`].reduce((value, char) => (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0, 73);
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const low = filter('lowpass', kit === '707' ? 8500 : 11000, 0.7, rate);
  const high = filter('highpass', hat ? (kit === '808' ? 5200 : 4200) : 900, 0.7, rate);
  const band = filter('bandpass', voice === 'clap' ? (kit === '909' ? 1500 : 1200) : 2200, voice === 'clap' ? 0.8 : 0.65, rate);
  const metalBand = filter('bandpass', kit === '808' ? 7800 : 6900, 0.85, rate);
  const dc = filter('highpass', 22, 0.7, rate);
  const frequencies = kit === '808' ? [205.3, 304.4, 369.6, 522.7, 540, 800]
    : kit === '909' ? [3179, 4847, 6173, 7351, 9713, 11291] : [3251, 4649, 7133, 8933];
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, n = random();
    const filtered = low(n), bright = high(filtered), mid = band(n);
    let value = 0;
    if (voice === 'kick') {
      const frequency = kit === '808' ? 51 + 82 * decay(t, 0.006) + 7 * decay(t, 0.055)
        : kit === '909' ? 53 + 105 * decay(t, 0.014) : 67 + 65 * decay(t, 0.009);
      phase += tau * frequency / rate;
      const body = Math.sin(phase) * (1 - decay(t, kit === '808' ? 0.001 : 0.0004));
      value = kit === '808' ? body * decay(t, 0.30) + bright * 0.035 * decay(t, 0.004)
        : kit === '909' ? Math.tanh(body * 1.65) * decay(t, 0.16) + bright * 0.28 * decay(t, 0.004)
          : body * decay(t, 0.085) + 0.25 * Math.sin(tau * 164 * t) * decay(t, 0.024) + mid * 0.6 * decay(t, 0.006);
    } else if (voice === 'snare') {
      const drum = Math.sin(tau * ((kit === '707' ? 183 : 185) * t + (kit === '909' ? 0.08 * (1 - decay(t, 0.008)) : 0)));
      const body = (kit === '909' ? Math.tanh(drum * 1.25) : drum) * decay(t, kit === '909' ? 0.055 : 0.045)
        + 0.65 * Math.sin(tau * (kit === '707' ? 337 : 330) * t) * decay(t, 0.032);
      value = kit === '808' ? body * 0.4 + bright * 1.3 * (1 - decay(t, 0.001)) * decay(t, 0.073)
        : kit === '909' ? body * 0.65 + Math.tanh(bright * 1.6) * decay(t, 0.095) + filtered * 0.35 * decay(t, 0.030)
          : body * 0.48 + bright * decay(t, 0.062) + mid * 0.9 * decay(t, 0.012);
    } else if (voice === 'clap') {
      const bursts = kit === '909' ? [0, 0.008, 0.016, 0.024] : kit === '707' ? [0, 0.009, 0.021] : [0, 0.011, 0.022];
      let envelope = 0;
      for (const start of bursts) envelope += decay(t - start, 0.0025);
      envelope += 0.55 * decay(t - bursts.at(-1), kit === '909' ? 0.065 : 0.055);
      value = (mid * 1.5 + bright * (kit === '707' ? 0.22 : 0.10)) * envelope;
    } else if (hat) {
      let metal = 0;
      for (const [partial, frequency] of frequencies.entries()) {
        const angle = tau * frequency * t + partial * 0.73;
        if (kit === '808') {
          // A finite odd-harmonic bank avoids the aliasing of naive digital square waves.
          for (let harmonic = 1; harmonic <= 31 && frequency * harmonic < rate * 0.46; harmonic += 2) metal += Math.sin(angle * harmonic) / harmonic / 6;
        } else metal += Math.sin(angle) * decay(t, 0.045 + partial * 0.037) / frequencies.length;
      }
      const closed = voice === 'closed-hat';
      const envelope = decay(t, closed ? (kit === '707' ? 0.017 : kit === '808' ? 0.016 : 0.025) : (kit === '808' ? 0.18 : 0.14));
      value = metalBand(kit === '808' ? metal : metal * 0.8 + bright * 0.65) * envelope * (1 - decay(t, 0.0004));
    } else if (voice === 'low-tom') {
      const frequency = kit === '707' ? 91 + 47 * decay(t, 0.009) : kit === '808' ? 76 + 28 * decay(t, 0.012) : 73 + 53 * decay(t, 0.022);
      phase += tau * frequency / rate;
      value = Math.sin(phase) * decay(t, kit === '808' ? 0.20 : kit === '909' ? 0.14 : 0.095);
      value += kit === '707' ? Math.sin(tau * 217 * t) * 0.25 * decay(t, 0.035) + mid * 0.25 * decay(t, 0.009)
        : bright * (kit === '909' ? 0.3 : 0.08) * decay(t, 0.012);
    } else if (voice === 'rim') {
      value = kit === '808' ? Math.sin(tau * 455 * t) * decay(t, 0.009) + Math.sin(tau * 1667 * t) * 0.8 * decay(t, 0.014)
        : kit === '909' ? Math.sin(tau * 480 * t) * decay(t, 0.007) + Math.sin(tau * 1970 * t) * decay(t, 0.010) + Math.sin(tau * 3330 * t) * 0.35 * decay(t, 0.006)
          : Math.sin(tau * 820 * t) * decay(t, 0.013) + Math.sin(tau * 1280 * t) * 0.6 * decay(t, 0.009) + mid * 0.4 * decay(t, 0.004);
    } else if (voice === 'shaker') {
      const envelope = kit === '808' ? decay(t, 0.017) : kit === '707' ? decay(t, 0.020) + 0.22 * decay(t - 0.025, 0.010)
        : (1 - decay(t, 0.0015)) * (decay(t, 0.022) + 0.3 * decay(t - 0.034, 0.016));
      value = bright * envelope;
    } else if (voice === 'rev-swell') {
      const rise = (t / lengths[kit][index]) ** 2.5;
      value = (filtered * 0.5 + bright * 0.8) * rise;
    }
    data[i] = dc(value) * Math.min(1, (data.length - 1 - i) / (rate * 0.005));
  }
  const bits = kit === '707' ? 127 : kit === '909' && hat ? 31 : 0;
  const envelopeDecay = kit === '707' ? [0.09, 0.075, 0.07, 0.02, 0.15, 0.11, 0.015, 0.025, 50][index]
    : hat ? (voice === 'closed-hat' ? 0.027 : 0.16) : 1;
  let carrierPeak = 0;
  for (let i = 0; i < data.length; i++) carrierPeak = Math.max(carrierPeak, Math.abs(data[i] / (bits ? decay(i / rate, envelopeDecay) : 1)));
  for (let i = 0; i < data.length; i++) {
    const envelope = bits ? decay(i / rate, envelopeDecay) : 1;
    const value = data[i] / (carrierPeak * envelope);
    // Apply decay after low-bit conversion, rather than quantizing a fading tail into zipper noise.
    data[i] = (bits ? Math.round(value * bits) / bits : value) * envelope;
  }
  const peak = data.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0);
  for (let i = 0; i < data.length; i++) data[i] *= levels[index] / peak;
  return { rate, data };
}

function kitPCM(kit, voice) {
  const key = `${kit}:${voice}`;
  if (!pcm.has(key)) pcm.set(key, synthesize(kit, voice));
  return pcm.get(key);
}

export function getKitDuration(kit, voice) {
  const { rate, data } = kitPCM(kit, voice);
  let end = data.length;
  while (end && data[end - 1] === 0) end--;
  return end / rate;
}

export function getKitBuffer(context, kit, voice) {
  const key = `${kit}:${voice}`;
  const { rate, data } = kitPCM(kit, voice);
  if (!buffers.has(context)) buffers.set(context, new Map());
  const cache = buffers.get(context);
  if (!cache.has(key)) {
    const buffer = context.createBuffer(1, data.length, rate);
    buffer.copyToChannel(data, 0);
    cache.set(key, buffer);
  }
  return cache.get(key);
}

export function prepareKits(context) {
  for (const kit of Object.keys(lengths)) for (const voice of voices) getKitBuffer(context, kit, voice);
}
