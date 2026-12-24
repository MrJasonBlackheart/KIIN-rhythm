// Procedural dry test sources, generated in code (no recorded or copyrighted material).
// Each returns a mono Float32Array at the given sample rate; the audition page plays the same buffer
// through every effect, so differences you hear come from the effects.

const TAU = Math.PI * 2;

function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

function mix(out, at, sr, src) {
  const start = Math.round(at * sr);
  for (let i = 0; i < src.length && start + i < out.length; i++) out[start + i] += src[i];
}

function kick(sr) {
  const n = Math.round(sr * 0.35), o = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = 45 + 110 * Math.exp(-t * 28);
    phase += (TAU * f) / sr;
    o[i] = Math.sin(phase) * Math.exp(-t * 11);
  }
  return o;
}

function snare(sr, seed = 7) {
  const n = Math.round(sr * 0.3), o = new Float32Array(n), rnd = lcg(seed);
  let hp = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, noise = rnd();
    hp = 0.82 * (hp + noise - prev); prev = noise;
    o[i] = hp * Math.exp(-t * 17) * 0.8 + Math.sin(TAU * 190 * t) * Math.exp(-t * 28) * 0.6;
  }
  return o;
}

function hat(sr, seed = 3) {
  const n = Math.round(sr * 0.06), o = new Float32Array(n), rnd = lcg(seed);
  let hp = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const noise = rnd();
    hp = 0.95 * (hp + noise - prev); prev = noise;
    o[i] = hp * Math.exp(-(i / sr) * 70) * 0.35;
  }
  return o;
}

function resonator(x, sr, freq, bw) {
  const r = Math.exp((-Math.PI * bw) / sr), a1 = 2 * r * Math.cos((TAU * freq) / sr), a2 = -r * r, b0 = 1 - r;
  const y = new Float32Array(x.length);
  let y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + a1 * y1 + a2 * y2;
    y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

const VOWELS = {
  ah: [[800, 80, 1], [1150, 90, 0.5], [2900, 120, 0.25]],
  oh: [[450, 70, 1], [800, 80, 0.5], [2830, 120, 0.15]],
  ee: [[300, 60, 1], [2300, 90, 0.4], [3000, 120, 0.3]],
};

function voiceNote(sr, freq, seconds, vowel) {
  const n = Math.round(sr * seconds), saw = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = freq * (1 + 0.004 * Math.sin(TAU * 5.5 * t) * Math.min(1, t * 3));
    phase = (phase + f / sr) % 1;
    saw[i] = 2 * phase - 1;
  }
  const out = new Float32Array(n);
  for (const [f, bw, amp] of VOWELS[vowel]) {
    const y = resonator(saw, sr, f, bw);
    for (let i = 0; i < n; i++) out[i] += y[i] * amp * 6;
  }
  const attack = Math.round(sr * 0.03), release = Math.round(sr * 0.18);
  for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / attack, (n - i) / release);
  return out;
}

function normalise(buf, peak) {
  let m = 0;
  for (const v of buf) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / m;
  return buf;
}

export const SOURCES = {
  snare: { label: 'Drum hit', make(sr) { const o = new Float32Array(Math.round(sr * 0.5)); mix(o, 0, sr, snare(sr)); return normalise(o, 0.7); } },
  groove: {
    label: 'Drum groove',
    make(sr, bpm = 100) {
      const beat = 60 / bpm, o = new Float32Array(Math.round(sr * beat * 4.5));
      [0, 1.5, 2.5].forEach((b) => mix(o, b * beat, sr, kick(sr)));
      [1, 3].forEach((b) => mix(o, b * beat, sr, snare(sr, 11 + b)));
      for (let b = 0; b < 8; b++) mix(o, (b / 2) * beat, sr, hat(sr, 5 + b));
      return normalise(o, 0.7);
    },
  },
  chord: {
    label: 'Chord stab',
    make(sr) {
      const o = new Float32Array(Math.round(sr * 0.6));
      for (const semi of [0, 3, 7, 10]) {
        const f = 261.63 * 2 ** (semi / 12);
        for (let i = 0; i < o.length; i++) {
          const t = i / sr;
          let s = 0;
          for (let h = 1; h <= 8; h++) s += Math.sin(TAU * f * h * t) / (h * h);
          o[i] += s * Math.exp(-t * 7) * Math.min(1, t * 400);
        }
      }
      return normalise(o, 0.6);
    },
  },
  impulse: { label: 'Impulse', make(sr) { const o = new Float32Array(Math.round(sr * 0.1)); o[8] = 0.5; return o; } },
  vocal: {
    label: 'Vocal-like phrase',
    make(sr) {
      const o = new Float32Array(Math.round(sr * 3.2));
      [[0, 261.63, 0.5, 'ah'], [0.55, 329.63, 0.5, 'oh'], [1.1, 392, 0.5, 'ah'], [1.65, 329.63, 1.2, 'ee']]
        .forEach(([at, f, len, v]) => mix(o, at, sr, voiceNote(sr, f, len, v)));
      return normalise(o, 0.6);
    },
  },
};
