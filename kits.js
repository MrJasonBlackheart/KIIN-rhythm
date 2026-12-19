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

// Deep Grit: dark, dirty, lo-fi voices. Every number here is a best-guess sound-design value to tune by ear.
const GRIT_LENGTHS = [0.75, 0.45, 0.36, 0.11, 0.55, 0.60, 0.13, 0.16, 1.4];
function synthesizeGrit(voice) {
  const index = voices.indexOf(voice);
  if (index < 0) throw new Error(`Unknown drum sound: deep-grit / ${voice}`);
  const rate = 22050, data = new Float32Array(Math.ceil(GRIT_LENGTHS[index] * rate));
  let seed = [...`grit:${voice}`].reduce((value, char) => (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0, 91);
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const dark = filter('lowpass', voice === 'kick' ? 1800 : 5200, 0.7, rate);
  const murk = filter('lowpass', 2600, 0.6, rate);
  const high = filter('highpass', voice === 'closed-hat' || voice === 'open-hat' ? 3200 : voice === 'shaker' ? 2600 : 380, 0.7, rate);
  const band = filter('bandpass', voice === 'clap' ? 1050 : 1800, 0.8, rate);
  const dc = filter('highpass', 24, 0.7, rate);
  let phase = 0, hold = 0;
  const hold2 = voice === 'closed-hat' || voice === 'open-hat' || voice === 'shaker' ? 3 : 2;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, n = random(), grain = dark(n), top = high(grain), mid = band(n);
    let value = 0;
    if (voice === 'kick') {
      phase += tau * (46 + 95 * decay(t, 0.018) + 8 * decay(t, 0.09)) / rate;
      value = Math.tanh(Math.sin(phase) * 2.4) * decay(t, 0.27) + murk(n) * 0.5 * decay(t, 0.006);
    } else if (voice === 'snare') {
      const tone = Math.sin(tau * 168 * t) * decay(t, 0.05) + 0.5 * Math.sin(tau * 262 * t) * decay(t, 0.03);
      value = Math.tanh((tone * 0.7 + top * 1.2 * decay(t, 0.13) + mid * 0.5 * decay(t, 0.02)) * 1.8);
    } else if (voice === 'clap') {
      let envelope = 0;
      for (const start of [0, 0.011, 0.023, 0.036]) envelope += decay(t - start, 0.003);
      envelope += 0.6 * decay(t - 0.036, 0.085);
      value = Math.tanh(mid * 1.6 * envelope);
    } else if (voice === 'closed-hat' || voice === 'open-hat') {
      value = top * decay(t, voice === 'closed-hat' ? 0.022 : 0.15) * (1 - decay(t, 0.0005)) * 1.4;
    } else if (voice === 'low-tom') {
      phase += tau * (72 + 60 * decay(t, 0.03)) / rate;
      value = Math.tanh(Math.sin(phase) * 1.8) * decay(t, 0.2) + murk(n) * 0.2 * decay(t, 0.01);
    } else if (voice === 'rim') {
      value = Math.sin(tau * 510 * t) * decay(t, 0.011) + 0.7 * Math.sin(tau * 1340 * t) * decay(t, 0.008) + mid * 0.5 * decay(t, 0.004);
    } else if (voice === 'shaker') {
      value = top * (1 - decay(t, 0.002)) * (decay(t, 0.04) + 0.3 * decay(t - 0.045, 0.02));
    } else value = (grain * 0.6 + top * 0.5) * (t / GRIT_LENGTHS[index]) ** 2.2;
    // Sample-and-hold plus 6-bit rounding is the lo-fi grit; the fade keeps tails from zipper noise.
    if (i % hold2 === 0) hold = Math.round(dc(value) * 31) / 31;
    data[i] = hold * Math.min(1, (data.length - 1 - i) / (rate * 0.005));
  }
  const peak = data.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0) || 1;
  for (let i = 0; i < data.length; i++) data[i] *= levels[index] / peak;
  return { rate, data };
}

// Deep Grit ships as real one-shots in kits/deep_grit/. Until they load (or if they cannot, e.g. offline from file://),
// the synthesized voices above play instead. Sample levels honor the kit.json gain_db staging.
const GRIT_ROLES = { kick: 'kick', snare: 'snare', clap: 'clap', 'closed-hat': 'hat_c', 'open-hat': 'hat_o', 'low-tom': 'tom_lo', rim: 'rim', shaker: 'shaker', 'rev-swell': 'crash_rev' };
let sampleVersion = 0, gritLoad;
// Carry this module's ?v=<sha> cache-buster onto the assets, so a publish never serves stale samples.
const kitUrl = name => { const url = new URL(`./kits/deep_grit/${name}`, import.meta.url); url.search = new URL(import.meta.url).search; return url; };
export function decodeWav16(bytes) {
  const view = new DataView(bytes);
  if (view.byteLength < 44 || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645) throw new Error('Not a WAV file.');
  let offset = 12, rate = 0, channels = 0, bits = 0;
  while (offset + 8 <= view.byteLength) {
    const id = view.getUint32(offset), size = view.getUint32(offset + 4, true), body = offset + 8;
    if (id === 0x666d7420) { channels = view.getUint16(body + 2, true); rate = view.getUint32(body + 4, true); bits = view.getUint16(body + 14, true); }
    if (id === 0x64617461) {
      if (bits !== 16 || !channels || !rate) throw new Error('Expected 16-bit PCM.');
      const frames = Math.floor(Math.min(size, view.byteLength - body) / 2 / channels), data = new Float32Array(frames);
      for (let i = 0; i < frames; i++) data[i] = view.getInt16(body + i * 2 * channels, true) / 32768;
      return { rate, data };
    }
    offset = body + size + (size & 1);
  }
  throw new Error('WAV has no audio data.');
}
export function loadKitSamples(kit = 'grit') {
  if (kit !== 'grit') return Promise.resolve(false);
  gritLoad ||= (async () => {
    const info = await (await fetch(kitUrl('kit.json'))).json();
    const loaded = new Map();
    await Promise.all(Object.entries(GRIT_ROLES).map(async ([voice, role]) => {
      const track = info.tracks[role], response = await fetch(kitUrl(`${track.sample}.wav`));
      if (!response.ok) throw new Error(`Missing ${track.sample}.wav`);
      const { rate, data } = decodeWav16(await response.arrayBuffer()), gain = 10 ** (track.gain_db / 20);
      loaded.set(`grit:${voice}`, { rate, data: data.map(value => value * gain) });
    }));
    for (const kind of ['crackle', 'hiss']) {
      const response = await fetch(kitUrl(`vinyl_${kind}_loop.wav`));
      if (!response.ok) throw new Error(`Missing vinyl ${kind}`);
      loaded.set(`vinyl:${kind}`, decodeWav16(await response.arrayBuffer()));
    }
    for (const kind of ['crackle', 'hiss']) vinylPCM.set(kind, loaded.get(`vinyl:${kind}`));
    for (const [key, value] of loaded) if (key.startsWith('grit:')) pcm.set(key, value);
    sampleVersion++;
    return true;
  })().catch(() => { gritLoad = undefined; return false; });
  return gritLoad;
}
// Vinyl loops (real pack samples once loaded, otherwise a synthesized hiss with sparse clicks).
const vinylPCM = new Map();
function syntheticVinyl(kind) {
  const rate = 22050, data = new Float32Array(rate * 3);
  let seed = kind === 'hiss' ? 5 : 11;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const smooth = filter('lowpass', 6000, 0.7, rate);
  for (let i = 0; i < data.length; i++) {
    const hiss = smooth(random()) * 0.08;
    data[i] = kind === 'hiss' ? hiss : (Math.abs(random()) > 0.9993 ? random() * 0.8 : 0) + hiss * 0.2;
  }
  return { rate, data };
}
// The long (90 s) record-surface sample is only fetched once the Vinyl effect is used.
let surfaceLoad;
export function loadSurface() {
  surfaceLoad ||= (async () => {
    const response = await fetch(kitUrl('vinyl_surface.wav'));
    if (!response.ok) throw new Error('Missing vinyl surface');
    vinylPCM.set('surface', decodeWav16(await response.arrayBuffer()));
    sampleVersion++;
    return true;
  })().catch(() => { surfaceLoad = undefined; return false; });
  return surfaceLoad;
}
export function getVinylBuffer(context, kind) {
  const key = `vinyl:${kind}:${sampleVersion}`;
  if (!buffers.has(context)) buffers.set(context, new Map());
  const cache = buffers.get(context);
  if (!cache.has(key)) {
    if (!vinylPCM.has(kind)) vinylPCM.set(kind, syntheticVinyl(kind));
    const { rate, data } = vinylPCM.get(kind), buffer = context.createBuffer(1, data.length, rate);
    buffer.copyToChannel(data, 0);
    cache.set(key, buffer);
  }
  return cache.get(key);
}
export const kitAssetUrl = kitUrl;

function kitPCM(kit, voice) {
  const key = `${kit}:${voice}`;
  if (!pcm.has(key)) pcm.set(key, (kit === 'grit' ? synthesizeGrit(voice) : synthesize(kit, voice)));
  return pcm.get(key);
}

export function getKitDuration(kit, voice) {
  const { rate, data } = kitPCM(kit, voice);
  let end = data.length;
  while (end && data[end - 1] === 0) end--;
  return end / rate;
}

export function getKitBuffer(context, kit, voice) {
  const key = `${kit}:${voice}:${sampleVersion}`;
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
  for (const kit of [...Object.keys(lengths), 'grit']) for (const voice of voices) getKitBuffer(context, kit, voice);
}
