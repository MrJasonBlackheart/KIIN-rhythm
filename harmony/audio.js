import { midiBytes, uid, DEFAULT_EFFECTS, validateEffects } from './core.js?v=980d7b2';
import { createInstrumentVoice, createMaster } from './voices.js?v=980d7b2';
import { createMixer, suiteHost } from './mixer.js?v=980d7b2';

export class SoundEngine {
  constructor(onStatus) {
    this.onStatus = onStatus;
    this.context = null;
    this.events = [];
    this.voices = new Map();
    this.audioVoices = new Set();
    this.midiCounts = new Map();
    this.output = null;
    this.access = null;
    this.effectSettings = { ...DEFAULT_EFFECTS };
  }
  async start() {
    if (!this.context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw new Error('Web Audio is unavailable in this browser.');
      this.context = suiteHost()?.getContext() || new Audio({ latencyHint: 'interactive' });
      this.master = createMaster(this.context);
      this.effects = createMixer(this.context, this.master, this.effectSettings);
    }
    if (this.context.state === 'running') { this.effects?.upgrade(); return; }
    let timeout;
    try {
      await Promise.race([
        this.context.resume(),
        new Promise((resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('The browser did not resume audio within four seconds.')), 4000);
        }),
      ]);
    } catch (error) {
      throw new Error(`Audio could not start: ${error.message} Focus the instrument, allow sound for this page, then press a root or Play again.`);
    } finally { clearTimeout(timeout); }
    this.effects?.upgrade();
    if (this.context.state !== 'running') throw new Error('Audio is paused. Press a root or Play again. If it stays silent, allow audio in your browser and retry.');
  }
  get now() { return this.context?.currentTime ?? 0; }
  setEffects(settings) {
    this.effectSettings = { ...validateEffects(settings) };
    this.effects?.update(this.effectSettings);
  }
  // Live edit of a track's pan and sends from its stored fields.
  setTrackMix(track) { this.effects?.setStrip(track); }
  removeTrack(track) { this.effects?.removeStrip(track); }
  note(track, pitch, time, duration = Infinity, velocity = 90) {
    const id = uid();
    const snapshot = { ...track, synth: { ...track.synth } };
    this.events.push({ type: 'on', id, track: snapshot, pitch, velocity, time });
    if (Number.isFinite(duration)) this.events.push({ type: 'off', id, time: time + duration });
    return id;
  }
  release(id, time = this.now) {
    const pending = this.events.find(e => e.id === id && e.type === 'on');
    // A late scheduler must not play an undispatched note after its hold ended.
    if (pending && (pending.time > time || time <= this.now)) {
      this.events = this.events.filter(e => e.id !== id);
      return;
    }
    const voice = this.voices.get(id);
    this.events.push({ type: 'off', id, time: Math.max(time, voice ? voice.start + .001 : time) });
  }
  tick(until = this.now + .07) {
    this.events.sort((a, b) => a.time - b.time || (a.type === 'off' ? -1 : 1));
    while (this.events.length && this.events[0].time <= until) {
      const e = this.events.shift();
      if (e.type === 'on') this.on(e); else this.off(e.id, e.time, e.immediate);
    }
  }
  send(bytes, time) {
    if (!this.output) return;
    try { this.output.send(bytes, performance.now() + Math.max(0, time - this.now) * 1000); }
    catch (error) { this.onStatus(`MIDI send failed: ${error.message}`); this.output = null; }
  }
  on(e) {
    if (e.track.mute) return;
    const voice = { track: e.track, pitch: e.pitch, start: e.time };
    if (e.track.route !== 'external') {
      voice.sound = createInstrumentVoice(this.context, e.track, e.pitch, e.velocity,
        Math.max(e.time, this.now), this.effects ? this.effects.strip(e.track) : this.master, () => this.audioVoices.delete(voice));
      this.audioVoices.add(voice);
    }
    if (e.track.route !== 'internal' && this.output) {
      const key = `${e.track.channel}:${e.pitch}`;
      const count = this.midiCounts.get(key) || 0;
      if (!count) this.send(midiBytes(e.track.channel, e.pitch, e.velocity), e.time);
      this.midiCounts.set(key, count + 1);
      voice.midiKey = key;
    }
    this.voices.set(e.id, voice);
  }
  off(id, time, immediate = false) {
    const voice = this.voices.get(id);
    if (!voice) return;
    const at = Math.max(time, this.now);
    if (voice.sound) {
      const release = immediate ? .015 : voice.track.synth.release;
      voice.sound.release(at, release);
    }
    if (voice.midiKey) {
      const count = (this.midiCounts.get(voice.midiKey) || 1) - 1;
      if (count <= 0) { this.send(midiBytes(voice.track.channel, voice.pitch, 0, false), Math.max(at, voice.start + .001)); this.midiCounts.delete(voice.midiKey); }
      else this.midiCounts.set(voice.midiKey, count);
    }
    this.voices.delete(id);
  }
  panic() {
    this.events = [];
    this.output?.clear();
    for (const id of this.voices.keys()) this.off(id, this.now, true);
    for (const voice of this.audioVoices) {
      voice.sound.release(this.now, .015);
    }
    this.effects?.clear();
    // Clear queued future note-ons too, including notes already released by the lookahead.
    if (this.output) for (let ch = 1; ch <= 16; ch++) {
      this.send([0xb0 + ch - 1, 123, 0], this.now);
      this.send([0xb0 + ch - 1, 120, 0], this.now);
    }
    this.midiCounts.clear();
  }
  silenceTrack(trackId) {
    const ids = new Set(this.events.filter(e => e.track?.id === trackId).map(e => e.id));
    for (const [id, voice] of this.voices) if (voice.track.id === trackId) ids.add(id);
    this.events = this.events.filter(e => !ids.has(e.id));
    for (const id of ids) {
      const voice = this.voices.get(id);
      if (voice) this.events.push({ type: 'off', id, time: Math.max(this.now, voice.start + .001), immediate: true });
    }
    for (const voice of this.audioVoices) if (voice.track.id === trackId) {
      voice.sound.release(this.now, .015);
    }
    this.tick();
  }
  async connectMidi() {
    if (!navigator.requestMIDIAccess) throw new Error('Web MIDI is unavailable here. Use desktop Chrome or Edge; internal sound still works.');
    this.access = await navigator.requestMIDIAccess({ sysex: false });
    return this.access;
  }
  setOutput(id) {
    this.panic();
    this.output = this.access?.outputs.get(id) || null;
  }
}
