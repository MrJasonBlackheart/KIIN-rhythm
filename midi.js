import { isTrackAudible } from './core.js?v=f7b0e0c';

export class MidiOutput {
  constructor(onChange, onError) {
    this.onChange = onChange;
    this.onError = onError;
    this.active = new Map();
    this.used = new Map();
    this.reconnectCleanup = new Map();
    this.queue = [];
    this.sounding = new Map();
    this.controllers = new Map();
    this.recentMessages = [];
  }

  transmit(output, data, timestamp = performance.now()) {
    output.send(data, timestamp);
    const now = performance.now();
    this.recentMessages = this.recentMessages.filter(item => item.timestamp >= now - 1000).slice(-4095);
    this.recentMessages.push({ id: output.id, name: output.name, manufacturer: output.manufacturer, data: [...data], timestamp });
  }

  isOwnEcho(input, data, timestamp) {
    const normalize = name => (name || '').toLowerCase().replace(/\b(input|output|in|out)\b/g, '').replace(/\s+/g, ' ').trim();
    return this.recentMessages.some(item => {
      const samePort = (input.id && input.id === item.id) || (normalize(input.name) && normalize(input.name) === normalize(item.name)
        && (!input.manufacturer || !item.manufacturer || input.manufacturer === item.manufacturer));
      return samePort && timestamp >= item.timestamp && timestamp - item.timestamp <= 30
        && data.length === item.data.length && item.data.every((byte, index) => byte === data[index]);
    });
  }

  async connect() {
    if (!isSecureContext) throw new Error('Web MIDI needs HTTPS or localhost.');
    if (!navigator.requestMIDIAccess) throw new Error('This browser does not support Web MIDI (Safari does not). Use Chrome, Edge or Opera on desktop; MIDI file export still works.');
    const access = await navigator.requestMIDIAccess({ sysex: false });
    this.flush();
    if (this.access) this.access.onstatechange = null;
    this.access = access;
    this.listen();
    this.onChange();
  }

  listen() {
    if (!this.access) return;
    this.access.onstatechange = event => {
      if (event.port.type === 'output' && event.port.state === 'disconnected') {
        this.flush();
        this.onError(new Error(`${event.port.name || 'MIDI output'} disconnected. Physical note-offs cannot reach an unplugged device; reconnect or use its panic control.`));
      }
      if (event.port.type === 'output' && event.port.state === 'connected' && this.reconnectCleanup.has(event.port.id)) {
        const channels = this.reconnectCleanup.get(event.port.id);
        this.reconnectCleanup.delete(event.port.id);
        for (const channel of channels) this.used.set(`${event.port.id}:${channel}`, { output: event.port, channel });
        this.flush();
      }
      this.onChange();
    };
  }

  get outputs() { return this.access ? [...this.access.outputs.values()].filter(port => port.state === 'connected') : []; }

  destination(state) {
    if (!this.access) return null;
    const id = state.midiOutput;
    if (!id) return null;
    const output = this.outputs.find(port => port.id === id);
    if (!output) throw new Error('A selected MIDI output is unavailable. Reconnect it or choose another route.');
    return output;
  }

  advance(now) {
    const future = [];
    for (const item of this.queue.sort((a, b) => a.timestamp - b.timestamp)) {
      if (item.timestamp > now) { future.push(item); continue; }
      const { event, output } = item;
      const key = `${output.id}:${event.channel}:${event.pitch}`;
      const channelKey = `${output.id}:${event.channel}`;
      if (event.type === 'on') this.sounding.set(key, item);
      if (event.type === 'off' && this.sounding.get(key)?.event.token === event.token) {
        if (this.controllers.get(`${channelKey}:176:64`)?.event.data[2] >= 64) this.sounding.set(key, { ...this.sounding.get(key), released: true });
        else this.sounding.delete(key);
      }
      if (event.type === 'control') {
        const status = event.data[0] & 0xf0;
        this.controllers.set(`${channelKey}:${status}:${status === 0xb0 ? event.data[1] : ''}`, item);
        if (status === 0xb0 && [64, 120, 123].includes(event.data[1])) {
          for (const [noteKey, note] of this.sounding) {
            if (note.output.id !== output.id || note.event.channel !== event.channel) continue;
            if (event.data[1] === 120 || event.data[1] === 123 || (event.data[2] < 64 && note.released)) this.sounding.delete(noteKey);
          }
        }
      }
    }
    this.queue = future;
  }

  send(state, event, timestamp = performance.now()) {
    const track = state.tracks.find(track => track.id === event.trackId);
    if (!track || (event.type !== 'off' && !isTrackAudible(state, track))) return;
    const output = this.destination(state);
    if (!output) return;
    this.advance(performance.now());
    const key = `${output.id}:${event.channel}:${event.pitch}`;
    // Keep even superseded offs: clearing a device queue may make one relevant again.
    this.queue.push({ event, output, timestamp });
    if (event.type === 'off' && this.active.get(key)?.token !== event.token) return;
    if (event.type === 'on') this.active.set(key, { token: event.token, output, channel: event.channel, pitch: event.pitch, trackId: track.id });
    if (event.type === 'off') this.active.delete(key);
    this.used.set(`${output.id}:${event.channel}`, { output, channel: event.channel });
    this.transmit(output, event.data, timestamp);
  }

  updateAudibility(state) {
    const now = performance.now();
    this.advance(now);
    const audible = item => {
      const track = state.tracks.find(track => track.id === item.event.trackId);
      return track && isTrackAudible(state, track);
    };
    const items = [...this.queue, ...this.sounding.values(), ...this.controllers.values()];
    const ports = new Set(items.filter(item => !audible(item)).map(item => item.output));
    return this.rebuild(state, ports, audible, now);
  }

  refreshPattern(state, canceled) {
    const now = performance.now();
    this.advance(now);
    const sounding = new Set([...this.sounding.values()].map(item => item.event.token));
    const keep = item => !canceled.has(item.event.token) || sounding.has(item.event.token);
    const ports = new Set(this.queue.filter(item => !keep(item)).map(item => item.output));
    if (!this.rebuild(state, ports, keep, now)) throw new Error('Pattern changed, but MIDI cleanup failed. Playback stopped; use the device panic control if notes remain.');
    return sounding;
  }

  rebuild(state, ports, keep, now) {
    if (!ports.size) return true;
    const affected = item => ports.has(item.output);
    const controls = [...this.controllers.values()].filter(item => affected(item) && keep(item));
    const sounding = [...this.sounding.values()].filter(item => affected(item) && keep(item));
    const queued = this.queue.filter(item => affected(item) && keep(item));
    // Web MIDI only clears an entire port, not individual messages. Panic affected ports,
    // then reconstruct their audible controllers, sounding notes and unsounded queue.
    // Shared-port sounding notes may retrigger; already transmitted device data is not recallable.
    if (this.flush(ports) === false) return false;
    for (const item of controls) this.send(state, item.event, now);
    for (const item of sounding) {
      this.send(state, item.event, now);
      if (item.released) this.send(state, { ...item.event, type: 'off', data: [0x80 | item.event.channel, item.event.pitch, 0] }, now);
    }
    for (const item of queued) this.send(state, item.event, item.timestamp);
    return true;
  }

  flush(ports = new Set([...this.used.values()].map(item => item.output))) {
    const failures = [];
    for (const output of ports) {
      try {
        output.clear();
        const now = performance.now();
        this.recentMessages = this.recentMessages.filter(item => item.id !== output.id || item.timestamp <= now);
        const channels = [...this.used.values()].filter(item => item.output.id === output.id).map(item => item.channel);
        if (output.state !== 'connected') {
          this.reconnectCleanup.set(output.id, new Set(channels));
          continue;
        }
        const notes = [...this.active.values(), ...[...this.sounding.values()].map(item => ({ output: item.output, channel: item.event.channel, pitch: item.event.pitch }))];
        for (const note of notes) if (note.output.id === output.id) this.transmit(output, [0x80 | note.channel, note.pitch, 0]);
        for (const channel of channels) {
          this.transmit(output, [0xb0 | channel, 64, 0]);
          this.transmit(output, [0xb0 | channel, 120, 0]);
          this.transmit(output, [0xb0 | channel, 123, 0]);
          this.transmit(output, [0xe0 | channel, 0, 64]);
        }
      } catch (error) {
        const channels = [...this.used.values()].filter(item => item.output.id === output.id).map(item => item.channel);
        this.reconnectCleanup.set(output.id, new Set(channels));
        failures.push(`${output.name || 'MIDI output'}: ${error.message}`);
      }
    }
    for (const [key, note] of this.active) if (ports.has(note.output)) this.active.delete(key);
    for (const [key, item] of this.used) if (ports.has(item.output)) this.used.delete(key);
    for (const [key, item] of this.sounding) if (ports.has(item.output)) this.sounding.delete(key);
    for (const [key, item] of this.controllers) if (ports.has(item.output)) this.controllers.delete(key);
    this.queue = this.queue.filter(item => !ports.has(item.output));
    if (failures.length) this.onError(new Error(`MIDI cleanup could not reach every destination: ${failures.join('; ')}. Use the device's panic control if notes remain.`));
    return failures.length === 0;
  }

  destroy() {
    this.flush();
    if (this.access) this.access.onstatechange = null;
  }
}
