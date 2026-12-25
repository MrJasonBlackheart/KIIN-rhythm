import { DEFAULT_EFFECTS, taper, trackParam, effectAmount, eventsInRange, planEvents, planSource, isTrackAudible, renderedNoteTime, voiceOf } from './core.js?v=980d7b2';
import { midiMessages } from './files.js?v=980d7b2';
import { createMixerEffects, suiteHost } from './mixer.js?v=980d7b2';
import { getKitBuffer, getKitDuration, getVinylBuffer, prepareKits, loadKitSamples, loadSurface } from './kits.js?v=980d7b2';

const sampleEnds = new WeakMap();
export function soundDuration(track, note, tempo, globalKit, sample) {
  let seconds;
  if (sample && track.useSample !== false) {
    if (!sampleEnds.has(sample)) {
      let end = 0;
      for (let channel = 0; channel < sample.numberOfChannels; channel++) {
        const data = sample.getChannelData(channel);
        let frame = data.length;
        while (frame > end && data[frame - 1] === 0) frame--;
        end = Math.max(end, frame);
      }
      sampleEnds.set(sample, end / sample.sampleRate);
    }
    seconds = sampleEnds.get(sample);
  } else seconds = getKitDuration(track.kit === 'global' ? globalKit : track.kit, voiceOf(track).id);
  const pitch = voiceOf(track).pitch;
  return Math.min(note.duration, seconds / 2 ** ((note.pitch - pitch) / 12) * tempo / 60);
}

export function soundLengths(state, track, sample, cycle = 0) {
  const otherId = track.id === 'open-hat' ? 'closed-hat' : track.id === 'closed-hat' ? 'open-hat' : null;
  const other = otherId && state.tracks.find(track => track.id === otherId), times = [];
  if (other && isTrackAudible(state, other)) {
    const from = cycle * track.bars * 4, to = from + track.bars * 4, loop = other.bars * 4;
    for (let turn = Math.max(0, Math.floor(from / loop) - 1); turn <= Math.floor(to / loop) + 1; turn++) {
      for (const note of other.notes) if (note.time < loop) times.push(renderedNoteTime(state, other, note, turn));
    }
    times.sort((a, b) => a - b);
  }
  const simultaneous = track.id === 'closed-hat' ? new Set(times) : null;
  return note => {
    const duration = soundDuration(track, note, state.tempo, state.kit, sample);
    if (!times.length) return duration;
    const time = renderedNoteTime(state, track, note, cycle);
    return simultaneous ? (simultaneous.has(time) ? 0 : duration) : Math.min(duration, firstAfter(times, time) - time);
  };
}

export function createEffects(context, output, settings = DEFAULT_EFFECTS) {
  let config = { ...DEFAULT_EFFECTS, ...settings }, impulse;
  const tracks = new Map();
  const room = () => {
    if (impulse) return impulse;
    impulse = context.createBuffer(2, Math.ceil(context.sampleRate * config.reverbDecay), context.sampleRate);
    const plate = config.reverbType === 'plate', pre = Math.round(context.sampleRate * 0.012);
    let seed = plate ? 40961 : 62913;
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let previous = 0;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        if (!plate) { data[i] = noise * Math.exp(-7 * i / data.length) * (1 - i / data.length); continue; }
        // A plate is dense and bright from the start: a short pre-delay, instant build-up and a tilted, steady decay.
        const t = i - pre, shaped = noise - 0.55 * previous;
        previous = noise;
        data[i] = t < 0 ? 0 : shaped * Math.exp(-6 * t / data.length) * (1 - Math.exp(-t / (context.sampleRate * 0.003))) * 0.7;
      }
    }
    return impulse;
  };
  // Dub delay: repeats darken as they recirculate. At 0 the feedback loop is the original, unfiltered one.
  const wireDelay = bus => {
    const dark = config.delayDark > 0;
    if (bus.dark !== dark) {
      bus.feedback.disconnect(); bus.tone.disconnect();
      if (dark) { bus.feedback.connect(bus.tone); bus.tone.connect(bus.delay); }
      else bus.feedback.connect(bus.delay);
      bus.dark = dark;
    }
    bus.tone.frequency.setTargetAtTime(20000 * 0.035 ** config.delayDark, context.currentTime, 0.02);
  };
  const clearTrack = id => {
    const bus = tracks.get(id);
    if (!bus) return;
    for (const node of Object.values(bus)) node?.disconnect?.();
    bus.reverb.buffer = null;
    tracks.delete(id);
  };
  return {
    connect(gain, track, note) {
      const reverb = effectAmount(track, note, 'reverb', note.time), delay = effectAmount(track, note, 'delay', note.time);
      if (!reverb && !delay) return [];
      if (!tracks.has(track.id)) {
        const reverb = context.createConvolver(), delay = context.createDelay(1);
        const feedback = context.createGain(), reverbOut = context.createGain(), delayOut = context.createGain();
        reverb.buffer = room(); delay.delayTime.value = config.delayTime; feedback.gain.value = config.delayFeedback;
        reverbOut.gain.value = 0.5; delayOut.gain.value = 0.5;
        const tone = context.createBiquadFilter(); tone.type = 'lowpass';
        reverb.connect(reverbOut); reverbOut.connect(output);
        delay.connect(feedback); delay.connect(delayOut); delayOut.connect(output);
        tracks.set(track.id, { reverb, delay, feedback, reverbOut, delayOut, tone, dark: undefined });
        wireDelay(tracks.get(track.id));
      }
      const bus = tracks.get(track.id), sends = [];
      for (const [amount, input] of [[reverb, bus.reverb], [delay, bus.delay]]) if (amount) {
        const send = context.createGain(); send.gain.value = amount;
        gain.connect(send); send.connect(input); sends.push(send);
      }
      return sends;
    },
    update(settings) {
      const newRoom = settings.reverbDecay !== config.reverbDecay || settings.reverbType !== config.reverbType;
      if (newRoom) impulse = undefined;
      config = { ...DEFAULT_EFFECTS, ...settings };
      for (const bus of tracks.values()) {
        if (newRoom) bus.reverb.buffer = room();
        bus.delay.delayTime.setTargetAtTime(config.delayTime, context.currentTime, 0.02);
        bus.feedback.gain.setTargetAtTime(config.delayFeedback, context.currentTime, 0.02);
        wireDelay(bus);
      }
    },
    clearTrack,
    destroy() { for (const id of tracks.keys()) clearTrack(id); impulse = undefined; },
  };
}

// Texture loops start at fixed offsets (not random) so live playback and exports are reproducible.
const TEXTURE_OFFSETS = { crackle: 0.137, hiss: 0.61, surface: 0.293 };
const textureOffset = kind => TEXTURE_OFFSETS[kind] ?? 0;

export function createNoise(context) {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 1234567;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed / 2147483648 - 1;
  }
  return buffer;
}

// Master bus: master gain -> [tape saturation] -> [tape wow] -> [bit crush] -> bus compressor -> [limiter] -> out.
// Bracketed stages are only wired in while their amount is above zero, so default settings are the original chain.
const METER_FLOOR = -60;
export function createMeter(context, source) {
  if (!context.createChannelSplitter || !context.createAnalyser || (globalThis.OfflineAudioContext && context instanceof globalThis.OfflineAudioContext)) return null;
  const splitter = context.createChannelSplitter(2), silent = context.createGain();
  silent.gain.value = 0; silent.connect(context.destination);
  const analysers = [0, 1].map(channel => {
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0;
    splitter.connect(analyser, channel); analyser.connect(silent);
    return analyser;
  });
  source.connect(splitter);
  const buffers = analysers.map(analyser => new Float32Array(analyser.fftSize));
  // Returns [left, right] as { rms, peak } in dBFS (floor -60).
  return { read() {
    return analysers.map((analyser, channel) => {
      const data = buffers[channel]; analyser.getFloatTimeDomainData(data);
      let sum = 0, peak = 0;
      for (let i = 0; i < data.length; i++) { const v = Math.abs(data[i]); sum += v * v; if (v > peak) peak = v; }
      const db = value => value > 0 ? Math.max(METER_FLOOR, 20 * Math.log10(value)) : METER_FLOOR;
      return { rms: db(Math.sqrt(sum / data.length)), peak: db(peak) };
    });
  } };
}

export function createOutput(context, master = 100, settings = DEFAULT_EFFECTS, startPlaying = true) {
  const gain = context.createGain();
  gain.gain.value = 0.65 * taper(master);
  const mix = context.createGain();
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -9;
  compressor.knee.value = 6;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.12;
  mix.connect(compressor);
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.06;
  // Final node before the speakers; the stereo meter listens here, after the limiter, and never changes the sound.
  const out = context.createGain();
  out.connect(context.destination);
  const meter = createMeter(context, out);
  const clip = context.createWaveShaper();
  clip.curve = Float32Array.from({ length: 3 }, (_, i) => (i - 1) * 0.97);
  const saturation = context.createWaveShaper(), crusher = context.createWaveShaper();
  let wow, playing = startPlaying, active = null, tail = null, config = { ...settings };
  const wiring = () => {
    const stages = [];
    if (config.tapeSat > 0) stages.push(saturation);
    if (config.tapeWow > 0) { wow ||= createWow(context); stages.push(wow.delay); }
    if (config.crush > 0) stages.push(crusher);
    return stages;
  };
  const layers = [
    { name: 'noise', curve: 2, parts: [{ kind: 'crackle', scale: 0.8 }, { kind: 'hiss', scale: 0.44 }] },
    { name: 'vinyl', curve: 1.5, parts: [{ kind: 'surface', scale: 1 }] },
  ];
  const update = next => {
    const before = config.tapeSat, beforeCrush = config.crush;
    config = { ...DEFAULT_EFFECTS, ...next };
    const stages = wiring(), key = stages.map(stage => stage === saturation ? 's' : stage === crusher ? 'c' : 'w').join('') || '-';
    if (config.tapeSat > 0 && (before !== config.tapeSat || active !== key)) {
      const drive = 1 + config.tapeSat * 3;
      saturation.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh(drive * (i / 1024 - 1)) / Math.sqrt(drive));
      saturation.oversample = '2x';
    }
    if (config.crush > 0 && (beforeCrush !== config.crush || active !== key)) {
      const steps = 2 ** (16 - config.crush * 11) / 2;
      crusher.curve = Float32Array.from({ length: 65537 }, (_, i) => Math.round((i / 32768 - 1) * steps) / steps);
    }
    if (config.tapeWow > 0) wow.set(config.tapeWow);
    if (active !== key) {
      gain.disconnect(); for (const stage of [saturation, crusher, wow?.delay]) stage?.disconnect();
      let node = gain;
      for (const stage of stages) { node.connect(stage); node = stage; }
      node.connect(mix);
      active = key;
    }
    const tailKey = config.limiter ? 'limit' : 'plain';
    if (tail !== tailKey) {
      compressor.disconnect(); limiter.disconnect(); clip.disconnect();
      if (config.limiter) { compressor.connect(limiter); limiter.connect(clip); clip.connect(out); }
      else compressor.connect(out);
      tail = tailKey;
    }
    // Noise (hiss + crackle loops) and Vinyl (long surface sample) only sound while playing; each loop starts at a random offset.
    for (const layer of layers) {
      const amount = config[layer.name], want = playing && amount > 0;
      for (const part of layer.parts) {
        const buffer = want ? getVinylBuffer(context, part.kind) : null;
        if (part.source && (!want || part.source.buffer !== buffer)) {
          const { source, level } = part, now = context.currentTime;
          level.gain.cancelScheduledValues(now); level.gain.setTargetAtTime(0, now, 0.03);
          source.stop(now + 0.25); source.onended = () => { source.disconnect(); level.disconnect(); };
          part.source = part.level = undefined;
        }
        if (want && !part.source) {
          const source = context.createBufferSource(), level = context.createGain();
          source.buffer = buffer; source.loop = true; level.gain.value = 0;
          source.connect(level); level.connect(gain); source.start(0, textureOffset(part.kind) * buffer.duration);
          Object.assign(part, { source, level });
        }
        if (part.source) part.level.gain.setTargetAtTime(amount ** layer.curve * part.scale, context.currentTime, 0.03);
      }
    }
  };
  update(config);
  gain.meter = meter;
  gain.fx = { update, setPlaying(value) { playing = value; update(config); } };
  return gain;
}

function createWow(context) {
  const delay = context.createDelay(0.05);
  delay.delayTime.value = 0.008;
  const slow = context.createOscillator(), flutter = context.createOscillator();
  const slowDepth = context.createGain(), flutterDepth = context.createGain();
  slow.frequency.value = 0.55; flutter.frequency.value = 6.3;
  slow.connect(slowDepth); flutter.connect(flutterDepth);
  slowDepth.connect(delay.delayTime); flutterDepth.connect(delay.delayTime);
  slow.start(); flutter.start();
  return { delay, set: amount => { slowDepth.gain.value = amount * 0.0035; flutterDepth.gain.value = amount * 0.0003; } };
}

const hatGroups = new WeakMap();
function firstAfter(times, time) {
  let low = 0, high = times.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (times[middle] <= time) low = middle + 1;
    else high = middle;
  }
  return times[low] ?? Infinity;
}
function setVoiceEnvelope(voice, now, choke = Infinity) {
  const { gain, time, end, amplitude, custom } = voice;
  const from = Math.max(time, now);
  if (from >= end) return;
  const fade = Math.min(0.004, (end - time) / 3);
  const attack = Math.min(0.002, (end - time) / 3);
  const levelAt = t => amplitude * Math.min(1, Math.max(0, (t - time) / attack))
    * Math.min(1, Math.max(0, (end - t) / fade))
    * (custom ? Math.exp(Math.log(0.0001 / amplitude) * Math.max(0, t - time - attack) / Math.max(0.001, end - time - attack)) : 1);
  gain.gain.cancelScheduledValues(from);
  if (choke <= from) { gain.gain.setValueAtTime(0, from); return; }
  gain.gain.setValueAtTime(levelAt(from), from);
  const fadeStart = Math.min(choke, end - fade);
  if (from < time + attack && time + attack < fadeStart) gain.gain.linearRampToValueAtTime(amplitude, time + attack);
  if (fadeStart > from) {
    if (custom) gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, levelAt(fadeStart)), fadeStart);
    else gain.gain.setValueAtTime(amplitude, fadeStart);
  }
  gain.gain.linearRampToValueAtTime(0, Math.min(end, Math.max(from, fadeStart) + fade));
}
function refreshHats(context, group) {
  const openTimes = new Set([...group.open].map(voice => voice.time));
  const closedTimes = [...group.closed].map(voice => voice.time).sort((a, b) => a - b);
  const update = (voice, choke) => {
    if (voice.lastChoke === choke) return;
    voice.lastChoke = choke;
    setVoiceEnvelope(voice, context.currentTime, choke);
  };
  for (const closed of group.closed) {
    let choke = closed.committedChoke;
    if (openTimes.has(closed.time)) {
      choke = closed.time;
      if (closed.time < context.currentTime) closed.committedChoke = choke;
    }
    update(closed, choke);
  }
  for (const open of group.open) {
    let choke = open.committedChoke;
    const closed = firstAfter(closedTimes, open.time);
    if (closed < open.end) {
      choke = Math.min(choke, closed);
      if (closed < context.currentTime) open.committedChoke = Math.min(open.committedChoke, closed);
    }
    update(open, choke);
  }
}
function removeHat(context, group, voice) {
  // Commit past closures, but undo canceled future closures (e.g. mute during lookahead).
  refreshHats(context, group);
  group.open.delete(voice); group.closed.delete(voice);
  refreshHats(context, group);
}

export function triggerVoice(context, output, noise, track, event, time, secondsPerBeat, globalKit, sample, sources = new Set(), chokeTime = null, effects) {
  if (track.useSample === false) sample = undefined;
  const kit = track.kit === 'global' ? globalKit : track.kit;
  const tuning = 2 ** ((event.pitch - voiceOf(track).pitch + (track.tune || 0)) / 12);
  const source = context.createBufferSource();
  source.buffer = sample || getKitBuffer(context, kit, voiceOf(track).id);
  source.playbackRate.value = tuning;
  const gain = context.createGain();
  const sends = effects?.connect(gain, track, event) || [];
  const decay = (track.decay ?? 100) / 100, natural = source.buffer.duration / tuning;
  const end = time + Math.max(0.005, decay <= 1 ? Math.min(natural, event.duration * secondsPerBeat) * decay : Math.min(natural, event.duration * secondsPerBeat * decay));
  const voice = { source, gain, time, end, amplitude: Math.max(0.0001, event.velocity / 127 * (event.level ?? 1) * (sample ? 0.9 : 1)), custom: Boolean(sample), committedChoke: Infinity, lastChoke: Infinity };
  const hat = chokeTime === null && (track.id === 'open-hat' || track.id === 'closed-hat');
  if (hat && !hatGroups.has(context)) hatGroups.set(context, { open: new Set(), closed: new Set() });
  const group = hatGroups.get(context);
  let stopped = false;
  voice.stop = () => {
    if (stopped) return;
    stopped = true;
    if (hat) removeHat(context, group, voice);
    source.stop();
    sources.delete(voice);
  };
  source.onended = () => {
    if (hat && !stopped) removeHat(context, group, voice);
    source.disconnect(); gain.disconnect(); panner?.disconnect(); sends.forEach(send => send.disconnect()); sources.delete(voice);
  };
  let panner = null;
  if (context.createStereoPanner && event.pan) { panner = context.createStereoPanner(); panner.pan.value = Math.max(-1, Math.min(1, event.pan)); }
  source.connect(gain);
  // With the mixer engine the dry signal goes through the track's strip; otherwise straight to the master.
  const destination = effects?.strip?.(track) || output;
  if (panner) { gain.connect(panner); panner.connect(destination); } else gain.connect(destination);
  setVoiceEnvelope(voice, context.currentTime, chokeTime ?? Infinity);
  if (hat) {
    group[track.id === 'open-hat' ? 'open' : 'closed'].add(voice);
    refreshHats(context, group);
  }
  sources.add(voice);
  source.start(time); source.stop(end);
  return voice;
}

const LATE_GRACE_SECONDS = 0.25;

export class DrumEngine {
  constructor(state, onPosition, onError, midi) {
    this.state = state;
    this.onPosition = onPosition;
    this.onError = onError;
    this.midi = midi;
    this.sources = new Set();
    this.trackSources = new Map();
    this.samples = new Map();
    this.running = false;
    this.generation = 0;
    this.pendingOffs = [];
    this.scheduled = new Map();
    this.scheduledTracks = new Map();
    this.fills = [];
    this.armedFills = [];
  }

  // Queues a fill over the pattern from the next bar. While stopped it is armed for the first bar.
  queueFill(fill) {
    if (!this.running) { this.armedFills.push(fill); return 0; }
    const start = Math.ceil(this.fromBeat / 4 - 1e-9) * 4;
    this.fills.push({ fill, start });
    return start;
  }

  // Fill ids that are waiting for the next bar or playing right now, by heard beat.
  fillStatus() {
    const beat = this.heardBeat, queued = new Set(this.armedFills.map(fill => fill.id)), playing = new Set();
    for (const { fill, start } of this.fills) (beat < start ? queued : beat < start + 4 ? playing : new Set()).add(fill.id);
    return { queued, playing };
  }

  ensureContext() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) throw new Error('This browser does not support Web Audio. Try a current browser.');
    if (!this.context) {
      this.context = suiteHost()?.getContext() || new AudioContext();
      this.master = createOutput(this.context, this.state.master, this.state.effects, false);
      this.noise = createNoise(this.context);
      this.context.onstatechange = () => {
        if (this.running && this.context.state !== 'running') {
          this.stop();
          this.onError(new Error('Audio was interrupted. Press Play to resume from the beginning.'));
        }
      };
    }
    return this.context;
  }

  async start() {
    const generation = ++this.generation;
    const context = this.ensureContext();
    await context.resume();
    if (generation !== this.generation) return false;
    if (context.state !== 'running') throw new Error('Audio could not start. Press Play to try again.');
    await loadKitSamples();
    if (this.state.effects.vinyl > 0) await loadSurface();
    if (generation !== this.generation) return false;
    prepareKits(context);
    await this.upgradeMixer(context);
    if (generation !== this.generation) return false;
    this.running = true;
    this.master?.fx?.setPlaying(true);
    this.rewind();
    if (!this.running) return false;
    this.timer = setInterval(() => this.schedule(), 25);
    this.animate();
    return true;
  }

  // Suite: get everything loaded and wired so a shared start time can be honoured.
  async prepare() {
    const context = this.ensureContext();
    await context.resume();
    await loadKitSamples();
    if (this.state.effects.vinyl > 0) await loadSurface();
    prepareKits(context);
    await this.upgradeMixer(context);
  }

  // Switch to the shared reverb/delay engine once, before any scheduled playback. Falls back to the original effects.
  async upgradeMixer(context) {
    if (this.mixerTried) return;
    this.mixerTried = true;
    const mixer = await createMixerEffects(context, this.master, this.state.effects);
    if (!mixer) return;
    this.effects?.destroy();
    this.effects = mixer;
    mixer.syncTracks(this.state.tracks);
  }

  updateEffects() {
    this.effects?.syncTracks?.(this.state.tracks);
    this.effects?.update(this.state.effects);
    this.master?.fx?.update(this.state.effects);
    if (this.running && this.state.effects.vinyl > 0) loadSurface().then(() => this.running && this.master?.fx?.update(this.state.effects));
  }

  setMaster() {
    if (this.master) this.master.gain.setTargetAtTime(0.65 * taper(this.state.master), this.context.currentTime, 0.01);
  }

  // Live pad hit: sounds immediately with the track's current volume and effects; velocity is 1-127.
  playPad(track, velocity) {
    const context = this.ensureContext();
    if (context.state !== 'running') context.resume().catch(() => {});
    this.effects ||= createEffects(context, this.master, this.state.effects);
    const voice = voiceOf(track), sources = this.trackSources.get(track.id) || new Set();
    this.trackSources.set(track.id, sources);
    const beat = this.running ? this.beat : 0;
    const event = { id: 'pad', time: beat, pitch: voice.pitch, velocity, duration: voice.duration, trackId: track.id, level: taper(trackParam(track, 'volume', this.running ? beat : undefined)), pan: (trackParam(track, 'pan', this.running ? beat : undefined) - 50) / 50, token: `pad:${performance.now()}` };
    const secondsPerBeat = 60 / this.state.tempo;
    triggerVoice(context, this.master, this.noise, track, event, context.currentTime + 0.005, secondsPerBeat, this.state.kit, this.samples.get(track.id), {
      add: source => { sources.add(source); this.sources.add(source); },
      delete: source => { sources.delete(source); this.sources.delete(source); },
    }, null, this.effects);
  }

  get beat() {
    return this.context && this.running ? Math.max(0, this.anchorBeat + (this.context.currentTime - this.anchorTime) * this.state.tempo / 60) : 0;
  }

  // Seconds between a note being scheduled and it reaching the speakers (Bluetooth/AirPlay can add seconds).
  get outputLatency() {
    const context = this.context;
    const latency = (context?.outputLatency || 0) + (context?.baseLatency || 0);
    return Number.isFinite(latency) ? Math.min(Math.max(latency, 0), 4) : 0;
  }

  // The beat currently being heard, which is what the playhead and live recording should follow.
  get heardBeat() {
    return this.context && this.running ? Math.max(0, this.beat - this.outputLatency * this.state.tempo / 60) : 0;
  }

  // Loop-bar mode repeats each row's viewed bar. Changes take effect at the next bar boundary,
  // after everything already scheduled; turning it off resumes the sequence from the viewed bar.
  setLoopMode(on) {
    this.loopMode = Boolean(on);
    this.retarget();
  }

  loopBars() {
    return Object.fromEntries(this.state.tracks.map(track => [track.id, Math.min(track.editBar, track.bars - 1)]));
  }

  retarget() {
    if (!this.running) return;
    const boundary = Math.ceil(Math.max(this.fromBeat, this.beat) / 4 - 1e-9) * 4, bars = this.loopBars();
    const segment = this.loopMode ? { start: boundary, loop: bars }
      : { start: boundary, shift: Object.fromEntries(this.state.tracks.map(track => [track.id, bars[track.id] * 4 - boundary])) };
    this.plan = [...(this.plan || [{ start: 0 }]).filter(item => item.start < boundary), { ...segment, id: ++this.planId }];
  }

  sourceTick(track, tick) {
    return this.plan ? planSource(this.plan, track, tick / 4) * 4 : tick;
  }

  rewind() {
    this.planId = 0;
    this.plan = this.loopMode ? [{ start: 0, id: 0, loop: this.loopBars() }] : null;
    this.clearSound();
    this.anchorBeat = 0;
    this.fromBeat = 0;
    this.fills = this.armedFills.splice(0).map(fill => ({ fill, start: 0 }));
    this.anchorTime = suiteHost()?.takeStart() ?? (this.context?.currentTime || 0) + 0.045;
    this.onPosition(null);
    if (this.running) this.schedule();
  }

  changeTempo(tempo) {
    const beat = this.beat;
    this.state.tempo = tempo;
    if (this.running) {
      const history = new Map([...this.scheduled].filter(([, time]) => time < beat));
      this.clearSound();
      this.scheduled = history;
      this.anchorBeat = beat;
      this.fromBeat = beat;
      this.anchorTime = this.context.currentTime + 0.025;
    }
  }

  updateAudibility() {
    try {
      const audible = new Set(this.state.tracks.filter(track => isTrackAudible(this.state, track)).map(track => track.id));
      for (const [id, sources] of this.trackSources) {
        if (audible.has(id)) continue;
        for (const source of sources) { source.stop(); this.sources.delete(source); }
        sources.clear();
      }
      for (const track of this.state.tracks) if (!audible.has(track.id)) this.effects?.clearTrack(track.id);
      this.pendingOffs = this.pendingOffs.filter(message => audible.has(message.trackId));
      this.midi?.updateAudibility(this.state);
      if (!this.running) return;
      const currentBeat = this.anchorBeat + (this.context.currentTime - this.anchorTime) * this.state.tempo / 60;
      for (const [token, time] of this.scheduled) {
        if (time >= currentBeat && !audible.has(this.scheduledTracks.get(token))) {
          this.scheduled.delete(token);
          this.scheduledTracks.delete(token);
        }
      }
      // Refill only the unsounded lookahead; retained tokens protect audible tracks from duplicates.
      this.fromBeat = Math.min(this.fromBeat, Math.max(0, currentBeat));
      this.schedule();
    } catch (error) {
      this.stop();
      this.onError(error);
    }
  }

  refreshPattern(trackIds) {
    if (!this.running) return true;
    try {
      const now = this.context.currentTime;
      const beat = this.anchorBeat + (now - this.anchorTime) * this.state.tempo / 60;
      const canceled = new Set();
      for (const id of trackIds) for (const source of this.trackSources.get(id) || []) if (source.time >= now) source.stop();
      for (const [token, time] of this.scheduled) if (time >= beat && trackIds.has(this.scheduledTracks.get(token))) {
        canceled.add(token);
        this.scheduled.delete(token); this.scheduledTracks.delete(token);
      }
      const sounding = this.midi?.refreshPattern(this.state, canceled) || new Set();
      this.pendingOffs = this.pendingOffs.filter(message => !canceled.has(message.token) || sounding.has(message.token));
      this.fromBeat = Math.max(0, Math.min(this.fromBeat, beat));
      this.schedule();
      return this.running;
    } catch (error) {
      this.stop(); this.onError(error); return false;
    }
  }

  schedule() {
    if (!this.running) return;
    try {
      const now = this.context.currentTime;
      const secondsPerBeat = 60 / this.state.tempo;
      const currentBeat = this.anchorBeat + (now - this.anchorTime) / secondsPerBeat;
      let endBeat = this.anchorBeat + (now + 0.1 - this.anchorTime) / secondsPerBeat;
      // A queued pattern switch lands exactly on its loop boundary: plan up to it, switch, then plan the rest.
      const pending = this.pendingSwitch;
      const crossing = Boolean(pending) && endBeat >= pending.beat;
      if (crossing) endBeat = pending.beat;
      // A stalled timer (busy main thread, throttled tab) must not silently drop notes that were due
      // meanwhile: play them late, but give up on anything older than the grace window.
      const from = Math.max(this.fromBeat, currentBeat - LATE_GRACE_SECONDS / secondsPerBeat, 0);
      if (endBeat <= from) {
        if (crossing) { this.pendingSwitch = null; pending.apply(); this.schedule(); }
        return;
      }
      const tracks = this.state.tracks.filter(track => isTrackAudible(this.state, track));
      const events = planEvents(this.state, from, endBeat, tracks, this.fills, this.plan).filter(event => !this.scheduled.has(event.token));
      const notes = events.filter(event => event.kind === 'note');
      this.effects ||= createEffects(this.context, this.master, this.state.effects);
      if (notes.length > 256 || this.sources.size + notes.length * 3 > 4096) throw new Error('Playback stopped: this passage is too dense for safe live audio. Reduce overlapping notes or sound durations; your project is unchanged.');
      for (const event of events) {
        this.scheduled.set(event.token, event.time);
        this.scheduledTracks.set(event.token, event.trackId);
      }
      for (const [token, time] of this.scheduled) if (time < currentBeat - 64) {
        this.scheduled.delete(token);
        this.scheduledTracks.delete(token);
      }
      for (const event of events) {
        if (event.kind !== 'note') continue;
        const track = this.state.tracks.find(track => track.id === event.trackId);
        const time = Math.max(now, this.anchorTime + (event.time - this.anchorBeat) * secondsPerBeat);
        if (!this.trackSources.has(track.id)) this.trackSources.set(track.id, new Set());
        const sources = this.trackSources.get(track.id);
        triggerVoice(this.context, this.master, this.noise, track, event, time, secondsPerBeat, this.state.kit, this.samples.get(track.id), {
          add: source => { sources.add(source); this.sources.add(source); },
          delete: source => { sources.delete(source); this.sources.delete(source); },
        }, null, this.effects);
      }
      const messages = midiMessages(this.state, events, Infinity);
      const due = [...this.pendingOffs, ...messages].sort((a, b) => a.time - b.time || ({ off: 0, control: 1, on: 2 }[a.type] - { off: 0, control: 1, on: 2 }[b.type]));
      this.pendingOffs = [];
      for (const message of due) {
        if (message.time >= endBeat) { this.pendingOffs.push(message); continue; }
        const time = this.anchorTime + (message.time - this.anchorBeat) * secondsPerBeat;
        this.midi?.send(this.state, message, performance.now() + Math.max(0, time - now) * 1000);
      }
      this.fromBeat = endBeat;
      this.fills = this.fills.filter(item => item.start + 8 > currentBeat);
      if (crossing) { this.pendingSwitch = null; pending.apply(); this.schedule(); }
    } catch (error) {
      this.stop();
      this.onError(error);
    }
  }

  // Runs apply() on the next multiple of lengthBeats (the pattern loop) so the change lands between loops.
  queueSwitch(lengthBeats, apply) {
    const beat = Math.max(this.fromBeat, this.beat);
    this.pendingSwitch = { beat: Math.ceil(beat / lengthBeats - 1e-9) * lengthBeats, apply };
  }
  cancelSwitch() { this.pendingSwitch = null; }

  animate() {
    if (!this.running) return;
    this.onPosition(this.heardBeat * 4);
    this.frame = requestAnimationFrame(() => this.animate());
  }

  clearSound() {
    for (const source of this.sources) source.stop();
    this.sources.clear();
    this.trackSources.clear();
    // The shared mixer lives as long as the context; only the original per-track effects are rebuilt after Stop.
    if (!this.effects?.engine) { this.effects?.destroy(); this.effects = null; }
    this.pendingOffs = [];
    this.scheduled.clear();
    this.scheduledTracks.clear();
    this.midi?.flush();
  }

  stop() {
    this.generation++;
    this.running = false;
    const pending = this.pendingSwitch;
    this.pendingSwitch = null;
    this.master?.fx?.setPlaying(false);
    clearInterval(this.timer);
    cancelAnimationFrame(this.frame);
    this.clearSound();
    this.onPosition(null);
    pending?.apply();
  }

  async decode(bytes) {
    if (bytes.byteLength > 5 * 1024 * 1024) throw new Error('Choose a sound file no larger than 5 MB.');
    const buffer = await this.ensureContext().decodeAudioData(bytes.slice(0));
    if (buffer.duration > 30 || buffer.duration <= 0) throw new Error('Custom sounds must be between 0 and 30 seconds.');
    return buffer;
  }

  async render(bars, trackId = 'all', { mixer = true } = {}) {
    if (!Number.isInteger(bars) || bars < 1 || bars > 64) throw new Error('Export length must be 1-64 whole bars.');
    // An explicit stem deliberately ignores mix mute/solo; collective renders follow the mix.
    const tracks = this.state.tracks.filter(track => trackId === 'all' ? isTrackAudible(this.state, track) : track.id === trackId);
    if (trackId !== 'all' && !tracks.length) throw new Error('Choose a track to render.');
    await loadKitSamples();
    if (this.state.effects.vinyl > 0) await loadSurface();
    const events = eventsInRange(this.state, 0, bars * 4, tracks);
    if (events.filter(event => event.kind === 'note').length > 16000) throw new Error('Audio export exceeds 16,000 note starts. Choose fewer bars or export one stem at a time.');
    const duration = bars * 4 * 60 / this.state.tempo;
    const context = new OfflineAudioContext(2, Math.ceil(duration * 44100), 44100);
    const output = createOutput(context, this.state.master, this.state.effects);
    const noise = createNoise(context);
    const effects = (mixer && await createMixerEffects(context, output, this.state.effects)) || createEffects(context, output, this.state.effects);
    // Offline has the complete timeline; avoid retaining/revisiting every historical hat hit.
    const closedHats = events.filter(event => event.kind === 'note' && event.trackId === 'closed-hat').map(event => event.time);
    const openHats = new Set(events.filter(event => event.kind === 'note' && event.trackId === 'open-hat').map(event => event.time));
    for (const event of events) {
      if (event.kind !== 'note') continue;
      const track = tracks.find(track => track.id === event.trackId);
      const choke = track.id === 'open-hat' ? firstAfter(closedHats, event.time)
        : track.id === 'closed-hat' && openHats.has(event.time) ? event.time : Infinity;
      triggerVoice(context, output, noise, track, event, event.time * 60 / this.state.tempo, 60 / this.state.tempo, this.state.kit, this.samples.get(track.id), undefined, choke * 60 / this.state.tempo, effects);
    }
    return context.startRendering();
  }

  async destroy() {
    this.stop();
    const context = this.context;
    this.context = null;
    if (context) {
      context.onstatechange = null;
      if (context.state !== 'closed') await context.close();
    }
  }
}
