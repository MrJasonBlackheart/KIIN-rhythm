import { PRESETS, clamp } from './core.js?v=e18144a';

const caches = new WeakMap();
function cacheFor(context) {
  if (!caches.has(context)) caches.set(context, { waves: new Map(), plucks: new Map(), noise: null });
  return caches.get(context);
}
function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000 * 2 - 1;
  };
}
function noiseBuffer(c) {
  const cache = cacheFor(c);
  if (!cache.noise) {
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate), data = b.getChannelData(0), random = randomGenerator(8731);
    for (let i = 0; i < data.length; i++) data[i] = random();
    cache.noise = b;
  }
  return cache.noise;
}
function harmonicWave(c, name, harmonics) {
  const waves = cacheFor(c).waves;
  if (!waves.has(name)) waves.set(name, c.createPeriodicWave(new Float32Array(harmonics.length), Float32Array.from(harmonics)));
  return waves.get(name);
}
function pulseWave(c, duty) {
  return harmonicWave(c, `pulse-${duty}`, Array.from({ length: 64 }, (_, n) =>
    n ? Math.sin(Math.PI * n * duty) / n : 0));
}
function pluckedBuffer(c, pitch, velocity) {
  const cache = cacheFor(c), bucket = Math.round(velocity * 5), key = `${pitch}:${bucket}`;
  if (cache.plucks.has(key)) return cache.plucks.get(key);
  const f = 440 * 2 ** ((pitch - 69) / 12), delay = Math.max(2, c.sampleRate / f - .5);
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * 3), c.sampleRate), data = b.getChannelData(0);
  const random = randomGenerator(311 + pitch * 71 + bucket), size = Math.ceil(delay + 1);
  for (let i = 0; i < size; i++) {
    const phase = i / size, displacement = phase < .22 ? phase / .22 : (1 - phase) / .78;
    data[i] = (displacement - .5) * 1.1 + random() * .035;
  }
  const feedback = 10 ** (-3 / f / (1.3 + bucket * .14));
  const read = index => {
    const i = Math.floor(index), part = index - i;
    return data[Math.max(0, i)] * (1 - part) + data[Math.max(0, i + 1)] * part;
  };
  for (let i = size; i < data.length; i++) data[i] = (read(i - delay) + read(i - delay - 1)) * .5 * feedback;
  // Bound this context-local cache: a long session should not retain every played key/velocity.
  if (cache.plucks.size >= 48) cache.plucks.delete(cache.plucks.keys().next().value);
  cache.plucks.set(key, b);
  return b;
}

export function createMaster(c, destination = c.destination) {
  const input = c.createGain(), compressor = c.createDynamicsCompressor(), ceiling = c.createWaveShaper();
  input.gain.value = .23;
  compressor.threshold.value = -12; compressor.knee.value = 6; compressor.ratio.value = 12;
  ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => .85 * Math.tanh((i / 1024 * 2 - 1) / .85));
  input.connect(compressor).connect(ceiling).connect(destination);
  return input;
}

export function createInstrumentVoice(c, track, pitch, velocity, at, destination, onEnded) {
  const p = track.synth, kind = PRESETS[track.preset].voice;
  const f = 440 * 2 ** ((pitch - 69) / 12), v = velocity / 127, width = p.width / 30;
  const nodes = [], sources = [];
  let stoppedAt = Infinity, ended = false, endedSources = 0, releaseStage = null;
  const keep = node => { nodes.push(node); return node; };
  const gain = (level = 1) => { const n = keep(c.createGain()); n.gain.value = level; return n; };
  const filter = (type, frequency, q = .7, db = 0) => {
    const n = keep(c.createBiquadFilter()); n.type = type; n.frequency.value = Math.min(frequency, c.sampleRate * .45);
    n.Q.value = q; n.gain.value = db; return n;
  };
  const envelope = gain(0), mix = gain(), lowpass = filter('lowpass', p.cutoff * (.55 + .65 * v), p.resonance);
  mix.connect(lowpass).connect(envelope).connect(destination);
  const trims = { felt: 1.7, glass: 3.6, electric: 1.05, grand: 1.4, cloud: 3.1, velvet: 2.45,
    pluck: 5.5, strings: 1.7, brass: 1.4, round: .95, rubber: 1.6, analog: 1.6, prism: 2.6, organ: 1.03, bell: 1.85, arcade: 2.85 };
  const level = .22 * track.volume * v ** 1.4 * trims[kind];
  function amplitudeAt(time) {
    if (releaseStage && time >= releaseStage.start) return releaseStage.level *
      clamp(1 - (time - releaseStage.start) / releaseStage.duration, 0, 1);
    const elapsed = time - at;
    if (elapsed <= 0) return 0;
    if (elapsed < p.attack) return level * elapsed / p.attack;
    if (elapsed < p.attack + p.decay) return level * (1 - (1 - p.sustain) * (elapsed - p.attack) / p.decay);
    return level * p.sustain;
  }
  envelope.gain.setValueAtTime(0, at);
  envelope.gain.linearRampToValueAtTime(level, at + p.attack);
  envelope.gain.linearRampToValueAtTime(level * p.sustain, at + p.attack + p.decay);

  function dispose() {
    if (ended) return;
    ended = true; nodes.forEach(n => n.disconnect()); onEnded?.();
  }
  function start(source, offset) {
    sources.push(source); nodes.push(source);
    source.onended = () => {
      endedSources++;
      // Some modulation-only nodes are not pulled after an early stop. Once any
      // ended source confirms the common stop deadline, disconnect the whole voice.
      if (endedSources === sources.length || c.currentTime >= stoppedAt) dispose();
    };
    if (offset === undefined) source.start(at); else source.start(at, offset);
    return source;
  }
  function branch(source, amount, pan = 0, decay = null, target = mix) {
    const amp = gain(amount), stereo = keep(c.createStereoPanner());
    stereo.pan.value = clamp(pan * width, -1, 1);
    source.connect(amp).connect(stereo).connect(target);
    if (decay) amp.gain.setTargetAtTime(.00001, at + .005, decay / 4);
    return amp;
  }
  function osc(wave, ratio = 1, amount = 1, detune = 0, pan = 0, decay = null, target = mix) {
    if (f * ratio >= c.sampleRate * .45) return null;
    const o = c.createOscillator();
    if (typeof wave === 'string') o.type = wave; else o.setPeriodicWave(wave);
    o.frequency.value = f * ratio; o.detune.value = detune;
    branch(o, amount, pan, decay, target); start(o); return o;
  }
  function modulate(parameter, rate, depth, delay = 0) {
    const o = c.createOscillator(), amp = gain(0); o.frequency.value = rate;
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(depth, at + delay + .15);
    o.connect(amp).connect(parameter); start(o);
  }
  function noise(amount, seconds, frequency, sustain = false) {
    const source = c.createBufferSource(), tone = filter('bandpass', frequency, .6);
    source.buffer = noiseBuffer(c); source.loop = sustain;
    source.connect(tone); branch(tone, amount, 0, sustain ? null : seconds, mix);
    start(source, (pitch * .031) % .5);
  }
  function body(frequency, db, q = 1) {
    const eq = filter('peaking', frequency, q, db);
    lowpass.disconnect(); lowpass.connect(eq).connect(envelope);
  }
  function filterContour(peak, settled, duration) {
    const max = c.sampleRate * .44;
    lowpass.frequency.setValueAtTime(Math.min(p.cutoff * .22, max), at);
    lowpass.frequency.exponentialRampToValueAtTime(Math.min(p.cutoff * peak, max), at + p.attack + .012);
    lowpass.frequency.exponentialRampToValueAtTime(Math.min(p.cutoff * settled, max), at + p.attack + duration);
  }
  function fm(ratio, index, tailIndex, decay, amount = .7, pan = 0) {
    const carrier = osc('sine', 1, amount, 0, pan), modulator = c.createOscillator(), depth = gain();
    modulator.frequency.value = Math.min(f * ratio, c.sampleRate * .4);
    depth.gain.setValueAtTime(f * index * (.25 + v * v), at);
    depth.gain.exponentialRampToValueAtTime(Math.max(.01, f * tailIndex), at + decay);
    modulator.connect(depth).connect(carrier.frequency); start(modulator);
    return carrier;
  }

  if (['felt', 'grand', 'glass'].includes(kind)) {
    const partials = kind === 'felt' ? [1, .34, .18, .09, .04, .018, .008] :
      kind === 'grand' ? [.72, .9, .72, .54, .38, .28, .19, .14, .095, .07] : [.7, .35, .8, .24, .46, .15];
    const ratios = kind === 'glass' ? [1, 2.003, 3.995, 5.012, 7.01, 9.02] : partials.map((_, i) => {
      const n = i + 1; return n * Math.sqrt(1 + (kind === 'grand' ? .00007 : .000025) * n * n);
    });
    const stretch = clamp((261.63 / f) ** .35, .5, 2.2);
    partials.forEach((amount, i) => {
      const touch = i === 0 ? 1 : .25 + 1.1 * v * v;
      const decay = (kind === 'glass' ? 3.7 : kind === 'grand' ? 5 : 3.8) * stretch /
        (1 + i * (kind === 'grand' ? .3 : .55)) * Math.sqrt(p.decay / 2);
      osc('sine', ratios[i], amount * touch * .45, (i % 2 ? 1 : -1) * width * 2, i % 2 ? .6 : -.6, decay);
    });
    if (kind !== 'glass') {
      osc('sine', 1.0001, .18, width * 6, .8, 4 * stretch);
      noise(kind === 'felt' ? .055 : .035 * v, .025, kind === 'felt' ? 950 : 3200);
      body(kind === 'felt' ? 320 : 190, 2.5, .7);
    }
  } else if (kind === 'electric') {
    fm(1, 2.6, .04, .65 * p.decay, .68, -.3);
    osc('sine', 3.003, .2 * v * v, width * 2, .5, .4);
    osc('sine', 1, .22, -width * 3, .3, 4);
    const tremolo = gain(1);
    mix.disconnect(); mix.connect(tremolo).connect(lowpass);
    modulate(tremolo.gain, 4.3, .1);
    body(700, 2, .8);
  } else if (kind === 'cloud') {
    [-1, -.62, -.23, .23, .62, 1].forEach((spread, i) => {
      const o = osc(i % 3 ? 'sawtooth' : 'triangle', 1, .14, spread * (2 + p.width), spread);
      modulate(o.detune, .13 + i * .027, 1.8 * width);
    });
    osc('sine', 2, .12, 0, 0);
    modulate(lowpass.frequency, .11, p.cutoff * .19);
    body(450, 1.5, .6);
  } else if (kind === 'velvet') {
    osc(pulseWave(c, .32), 1, .47, -p.width * .32, -.25);
    osc('triangle', 1, .35, p.width * .32, .25);
    osc('sine', 2, .1);
    modulate(lowpass.frequency, .37, p.cutoff * .06);
  } else if (kind === 'pluck') {
    const source = c.createBufferSource(); source.buffer = pluckedBuffer(c, pitch, v);
    const course = keep(c.createDelay(.02)); course.delayTime.value = width * .008;
    source.connect(course); branch(course, .3, .8);
    branch(source, .75, -.4); start(source);
    body(1100, 2, 1.3);
  } else if (kind === 'strings') {
    const bow = harmonicWave(c, 'bow', Array.from({ length: 48 }, (_, n) => n ? 1 / n ** 1.15 : 0));
    [-1, 0, 1].forEach((spread, i) => {
      const o = osc(bow, 1, .28, spread * (3 + p.width * .55), spread * .8);
      modulate(o.detune, 4.6 + i * .37, 4.5 + width * 3, .3);
    });
    noise(.022, 1, 2400, true); body(1450, 3, 1.2);
  } else if (kind === 'brass') {
    const a = osc('sawtooth', 1, .55, -width * 3, -.35), b = osc('square', 1, .2, width * 4, .35);
    for (const o of [a, b]) {
      o.detune.setValueAtTime(-24, at); o.detune.linearRampToValueAtTime(0, at + .09);
      modulate(o.detune, 5.2, 3.5, .3);
    }
    noise(.045 * v, .11, 1500); filterContour(1.05, .42, .38); body(1100, 4, 1.3);
  } else if (kind === 'round') {
    const o = osc('sine', 1, .85, 0, -.2);
    osc('sine', 2, .11 * v, 0, .65, .7);
    o.frequency.setValueAtTime(f * 1.045, at); o.frequency.exponentialRampToValueAtTime(f, at + .035);
  } else if (kind === 'rubber') {
    fm(1.5, 5.5, 1.1, .35 + p.decay * .3, .55, -.35);
    osc('sine', 1, .22, 0, .35); filterContour(1.7, .65, .3);
  } else if (kind === 'analog') {
    osc('sawtooth', 1, .58, -width * 4, -.25);
    osc(pulseWave(c, .24), 1, .22, width * 4, .25);
    osc('sine', 1, .2);
    filterContour(1.5, .22, p.decay + .03);
  } else if (kind === 'prism') {
    const sync = harmonicWave(c, 'sync', Array.from({ length: 48 }, (_, n) => n ? Math.sin(Math.PI * n / 3.4) / n : 0));
    const lead = osc(sync, 1, .68, -width * 3, -.45);
    osc('sawtooth', 2, .12, width * 6, .45);
    modulate(lead.detune, 5.7, 4 * width, .2); filterContour(1.25, .65, .5); body(2300, 3, 1);
  } else if (kind === 'organ') {
    const drawbars = harmonicWave(c, 'drawbars', [0, 1, .48, .32, .2, 0, .12, 0, .06]);
    const o = osc(drawbars, 1, .72, 0, -.2);
    osc('sine', 3, .19, 0, .2, .22); noise(.018, .012, 3200);
    modulate(o.detune, 6.7, p.width * .32);
  } else if (kind === 'bell') {
    fm(2.756, 3.1, .25, 2.8, .38, -.6);
    osc('sine', 2.756, .32, -width * 3, -.65, 3.5);
    osc('sine', 4.07, .24, width * 3, .65, 2.5);
    osc('sine', 1, .12, -width * 3, .3, 4.5);
  } else if (kind === 'arcade') {
    const o = osc(pulseWave(c, .125), 1, .66, 0, -.25);
    osc('triangle', 2, .17, 0, .5);
    modulate(o.detune, 7.8, 1.5 + width * 5, .08);
  } else {
    throw new Error(`Unknown instrument voice: ${kind}`);
  }
  return {
    envelope, sourceCount: sources.length, nodeCount: nodes.length,
    release(time, seconds) {
      if (ended || time >= stoppedAt) return;
      const t = Math.max(c.currentTime, time);
      const held = amplitudeAt(t);
      envelope.gain.cancelAndHoldAtTime(t);
      // Anchor a sustain plateau explicitly; cancelAndHold alone can leave a ramp
      // starting at the previous ADSR event when release is scheduled in advance.
      envelope.gain.setValueAtTime(held, t);
      envelope.gain.linearRampToValueAtTime(0, t + seconds);
      releaseStage = { start: t, duration: seconds, level: held };
      this.stop(t + seconds + .025);
    },
    stop(time) {
      if (ended || time >= stoppedAt) return;
      stoppedAt = time;
      for (const source of sources) source.stop(time);
    },
  };
}
