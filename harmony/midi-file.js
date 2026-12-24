// Original SMF codec. Reference: https://midimusic.github.io/tech/midispec.html
// No live MIDI or synthesizer state is read or written.
const PPQ = 960;
const MAX_BYTES = 16 * 1024 * 1024;
const MAX_TRACKS = 256;
const MAX_EVENTS = 250000;
const MAX_NOTES = 100000;
const MAX_VLQ = 0x0fffffff;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const legacyDecoder = new TextDecoder('windows-1252');

function fail(message) { throw new Error(`MIDI: ${message}`); }
function integer(value, low, high) {
  return Number.isInteger(value) && value >= low && value <= high;
}
function vlq(value) {
  if (!integer(value, 0, MAX_VLQ)) fail('Event delta exceeds the four-byte SMF timing limit.');
  const bytes = [value & 127];
  while ((value = Math.floor(value / 128))) bytes.unshift((value & 127) | 128);
  return bytes;
}
function uint32(value) {
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}
function chunk(type, data) {
  const result = new Uint8Array(8 + data.length);
  result.set([...type].map(c => c.charCodeAt(0)));
  result.set(uint32(data.length), 4);
  result.set(data, 8);
  return result;
}
function nameEvent(name) {
  const bytes = encoder.encode(name);
  return [0, 255, 3, ...vlq(bytes.length), ...bytes];
}

/**
 * Export actual track.notes exactly once, INCLUDING muted and empty tracks.
 * Returns a type-1 SMF Uint8Array at 960 ticks/quarter, with 4/4 and one tempo.
 * Timing is rounded to the nearest tick (positive durations get at least one).
 * No patterns, guide notes, routing, volume, presets, or synth/effect settings
 * are exported. All notes must fit their track's bars * 4 loop.
 */
export function exportMidi(project) {
  if (!project || !Number.isFinite(project.tempo) || project.tempo < 40 || project.tempo > 240 ||
      typeof project.name !== 'string' || project.name.length > 200 ||
      !Array.isArray(project.tracks) || !integer(project.tracks.length, 1, 16)) {
    fail('Export requires a project with a name, tempo 40–240, and 1–16 tracks.');
  }
  const tempo = Math.round(60000000 / project.tempo);
  let totalNotes = 0, end = 0;
  const musicalTracks = project.tracks.map((track, index) => {
    if (!track || typeof track.name !== 'string' || track.name.length > 80 ||
        !integer(track.channel, 1, 16) || !integer(track.bars, 1, 16) ||
        !Array.isArray(track.notes) || track.notes.length > 10000) {
      fail(`Invalid export track ${index + 1}; check its name, channel, bars and notes.`);
    }
    totalNotes += track.notes.length;
    if (totalNotes > MAX_NOTES) fail(`Export exceeds ${MAX_NOTES} notes.`);
    const channel = track.channel - 1, loopEnd = track.bars * 4 * PPQ;
    end = Math.max(end, loopEnd);
    const events = [];
    for (const [order, note] of track.notes.entries()) {
      if (!note || !integer(note.pitch, 0, 127) || !integer(note.velocity, 1, 127) ||
          !Number.isFinite(note.start) || note.start < 0 || note.start >= track.bars * 4 ||
          !Number.isFinite(note.duration) || note.duration <= 0 ||
          note.start + note.duration > track.bars * 4 + 1e-8) {
        fail(`Invalid note in export track ${index + 1}; notes must fit its loop.`);
      }
      const start = Math.min(loopEnd - 1, Math.round(note.start * PPQ));
      const finish = Math.min(loopEnd, Math.max(start + 1, Math.round((note.start + note.duration) * PPQ)));
      events.push({ tick: start, off: false, pitch: note.pitch, velocity: note.velocity, order });
      events.push({ tick: finish, off: true, pitch: note.pitch, velocity: 0, order });
    }
    // At a shared tick, all releases precede attacks, with stable pitch/input ties.
    events.sort((a, b) => a.tick - b.tick || Number(b.off) - Number(a.off) ||
      a.pitch - b.pitch || a.order - b.order);
    const bytes = [...nameEvent(track.name), 0, 255, 0x20, 1, channel];
    let tick = 0;
    for (const event of events) {
      bytes.push(...vlq(event.tick - tick), (event.off ? 0x80 : 0x90) | channel, event.pitch, event.velocity);
      tick = event.tick;
    }
    bytes.push(...vlq(loopEnd - tick), 255, 0x2f, 0);
    return chunk('MTrk', bytes);
  });
  const conductor = chunk('MTrk', [
    ...nameEvent(project.name), 0, 255, 0x51, 3, tempo >>> 16, (tempo >>> 8) & 255, tempo & 255,
    0, 255, 0x58, 4, 4, 2, 24, 8, ...vlq(end), 255, 0x2f, 0,
  ]);
  const count = musicalTracks.length + 1;
  const chunks = [chunk('MThd', [0, 1, count >>> 8, count & 255, PPQ >>> 8, PPQ & 255]),
    conductor, ...musicalTracks];
  const result = new Uint8Array(chunks.reduce((sum, item) => sum + item.length, 0));
  let offset = 0;
  for (const item of chunks) { result.set(item, offset); offset += item.length; }
  return result;
}

/**
 * Read format-0/1 PPQ SMF bytes without beat quantization.
 * Returns {format, ppq, tempo, tempoChanges:[{beat,bpm}], endBeat,
 *          tracks:[{name,channel,endBeat,notes:[{pitch,start,duration,velocity}]}], warnings}.
 * endBeat includes source EOT timing and actual note ends, including sustain;
 * the overall endBeat also includes conductor-only tracks and trailing rests.
 * Channels are 1-based; conductor-only tracks are omitted. Source tracks split
 * by channel, retaining their names. Empty named musical tracks are retained.
 * tempoChanges includes an implicit 120 BPM at beat zero when necessary;
 * tempo is the effective tempo at zero, not the first later tempo event.
 * Same-pitch overlaps pair FIFO within each source track/channel. CC64 sustain
 * is channel-global across tracks; CC120/121/123 are honored. Released notes
 * still sustained at the final EOT close there with a warning. Unreleased keys
 * are rejected. Zero-length notes are omitted with a warning.
 * Non-note performance controls, meters and sound settings aren't represented.
 * Limits: 16 MiB, 256 source tracks, 250,000 events, 100,000 note-ons,
 * 4096-byte track names, and 4,000,000 cross-track channel-mode visits.
 * App limits (16 split tracks / 64 beats) produce warnings, never truncation.
 */
export function parseMidi(input) {
  const bytes = input instanceof Uint8Array ? input :
    input instanceof ArrayBuffer ? new Uint8Array(input) : null;
  if (!bytes) fail('Pass an ArrayBuffer or Uint8Array containing a .mid file.');
  if (bytes.length > MAX_BYTES) fail('File exceeds the 16 MiB MIDI import limit.');
  let position = 0, boundary = bytes.length;
  const warnings = new Set();
  function need(count) {
    if (!Number.isSafeInteger(count) || count < 0 || position + count > boundary) {
      fail('Truncated file or invalid chunk/event length.');
    }
  }
  function byte() { need(1); return bytes[position++]; }
  function word() { return byte() * 256 + byte(); }
  function dword() { return byte() * 0x1000000 + byte() * 65536 + byte() * 256 + byte(); }
  function tag() { return String.fromCharCode(byte(), byte(), byte(), byte()); }
  function readVLQ() {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const b = byte();
      value = value * 128 + (b & 127);
      if (!(b & 128)) return value;
    }
    fail('Invalid VLQ: SMF values may use at most four bytes.');
  }
  function dataByte() {
    const value = byte();
    if (value > 127) fail('Invalid channel-message data byte (expected 0–127).');
    return value;
  }
  function text(start, length) {
    if (length > 4096) fail('Track name exceeds the 4096-byte import limit.');
    const data = bytes.subarray(start, start + length);
    // SMF text predates Unicode; accept conventional legacy Western names.
    let decoded;
    try { decoded = decoder.decode(data); }
    catch { decoded = legacyDecoder.decode(data); }
    return decoded.replace(/\0/g, '');
  }
  if (tag() !== 'MThd') fail('Not a Standard MIDI File: expected MThd header.');
  const headerLength = dword();
  if (headerLength < 6) fail('Invalid MIDI header length.');
  need(headerLength);
  const headerEnd = position + headerLength, format = word(), trackCount = word(), ppq = word();
  if (format === 2) fail('Format 2 contains independent sequences. Convert to format 0 or 1 first.');
  if (format !== 0 && format !== 1) fail(`Unsupported MIDI format ${format}; use format 0 or 1.`);
  if (ppq & 0x8000) fail('SMPTE time division is unsupported. Convert to PPQ timing first.');
  if (!ppq) fail('PPQ timing division must be greater than zero.');
  if (!trackCount || trackCount > MAX_TRACKS || (format === 0 && trackCount !== 1)) {
    fail(`Invalid track count; format 0 needs one track, and at most ${MAX_TRACKS} source tracks are supported.`);
  }
  position = headerEnd;
  const sources = [], events = [], tempos = [];
  let eventCount = 0, noteCount = 0, finalTick = 0, sequence = 0;
  while (position < bytes.length) {
    boundary = bytes.length;
    const type = tag(), length = dword();
    need(length);
    const trackEnd = position + length;
    if (type !== 'MTrk') {
      if (type === 'MThd') fail('Unexpected second MIDI header.');
      warnings.add('Unknown non-track chunks were ignored.');
      position = trackEnd;
      continue;
    }
    if (sources.length >= trackCount) fail('More MTrk chunks than the MIDI header declares.');
    boundary = trackEnd;
    const source = { name: '', groups: new Map(), prefix: null, conductor: false, end: 0 };
    const sourceIndex = sources.length;
    sources.push(source);
    let tick = 0, running = 0, ended = false;
    while (position < boundary) {
      if (++eventCount > MAX_EVENTS) fail(`File exceeds the ${MAX_EVENTS}-event import limit.`);
      tick += readVLQ();
      if (!Number.isSafeInteger(tick)) fail('Accumulated MIDI timing exceeds safe numeric precision.');
      let status = byte();
      if (status < 128) {
        if (!running) fail('Running status used without a preceding channel status.');
        position--;
        status = running;
      }
      if (status === 255) {
        running = 0;
        const meta = dataByte(), size = readVLQ();
        need(size);
        const start = position;
        position += size;
        const minimum = { 0: 2, 0x20: 1, 0x21: 1, 0x51: 3, 0x54: 5, 0x58: 4, 0x59: 2 }[meta];
        if (minimum !== undefined && size < minimum) fail('Invalid fixed-size MIDI meta-event length.');
        if (meta === 3) source.name = text(start, size);
        if (meta === 0x20) {
          if (bytes[start] > 15) fail('Invalid MIDI channel-prefix meta-event.');
          source.prefix = bytes[start];
        }
        if (meta === 0x51) {
          const micros = bytes[start] * 65536 + bytes[start + 1] * 256 + bytes[start + 2];
          if (!micros) fail('Tempo microseconds per quarter must be positive.');
          tempos.push({ tick, micros, sequence: sequence++ });
          source.conductor = true;
        }
        if (meta === 0x58) {
          source.conductor = true;
          if (!bytes[start]) fail('Invalid zero time-signature numerator.');
          if (bytes[start] !== 4 || bytes[start + 1] !== 2) {
            warnings.add('Non-4/4 time signatures are not represented; note beat timing is preserved.');
          }
        }
        if (meta === 0x2f) {
          if (size !== 0) fail('End-of-track meta-event must have zero length.');
          if (position !== boundary) fail('Unexpected data after end-of-track event.');
          ended = true;
          break;
        }
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        running = 0;
        const size = readVLQ();
        need(size); position += size;
        warnings.add('System-exclusive data is not imported.');
        continue;
      }
      if (status < 0x80 || status >= 0xf0) fail(`Invalid SMF event status 0x${status.toString(16)}.`);
      running = status;
      const kind = status >> 4, channel = status & 15, a = dataByte();
      const b = kind === 0xc || kind === 0xd ? 0 : dataByte();
      if (!source.groups.has(channel)) source.groups.set(channel, { notes: [], active: new Map() });
      if (kind === 8 || kind === 9) {
        const on = kind === 9 && b !== 0;
        if (on && ++noteCount > MAX_NOTES) fail(`File exceeds the ${MAX_NOTES}-note import limit.`);
        events.push({ tick, source: sourceIndex, channel, kind: on ? 'on' : 'off', a, b, sequence: sequence++ });
      } else if (kind === 0xb && [64, 120, 121, 123].includes(a)) {
        events.push({ tick, source: sourceIndex, channel, kind: 'control', a, b, sequence: sequence++ });
      } else {
        warnings.add('Programs, pitch bend, pressure and other non-note controls are not imported.');
      }
    }
    if (!ended) fail('Missing end-of-track event; re-save the file in a MIDI editor.');
    source.end = tick;
    finalTick = Math.max(finalTick, tick);
  }
  if (sources.length !== trackCount) fail('Fewer MTrk chunks than the MIDI header declares.');

  events.sort((a, b) => a.tick - b.tick || a.sequence - b.sequence);
  const pedals = Array(16).fill(false), sustained = Array.from({ length: 16 }, () => new Set());
  let controllerWork = 0;
  function close(note, tick) { note.duration = (tick - note.tick) / ppq; note.endTick = tick; }
  function release(note, channel, tick) {
    if (pedals[channel]) sustained[channel].add(note);
    else close(note, tick);
  }
  function releasePedal(channel, tick) {
    for (const note of sustained[channel]) close(note, tick);
    sustained[channel].clear();
  }
  // Only 16 channels; each active pitch uses a head-index queue, not O(n) shift.
  for (const event of events) {
    const { tick, channel, a, b } = event;
    const group = sources[event.source].groups.get(channel);
    if (event.kind === 'on') {
      const note = { pitch: a, start: tick / ppq, duration: null, velocity: b, tick };
      group.notes.push(note);
      if (!group.active.has(a)) group.active.set(a, { items: [], head: 0 });
      group.active.get(a).items.push(note);
    } else if (event.kind === 'off') {
      const queue = group.active.get(a);
      if (!queue || queue.head === queue.items.length) {
        warnings.add('Unmatched note-off events were ignored.');
      } else {
        release(queue.items[queue.head++], channel, tick);
        if (queue.head === queue.items.length) group.active.delete(a);
      }
    } else if (a === 64) {
      if (b < 64) releasePedal(channel, tick);
      pedals[channel] = b >= 64;
    } else if (a === 121) {
      releasePedal(channel, tick);
      pedals[channel] = false;
    } else {
      // Channel-mode commands apply to every source track sharing the channel.
      for (const source of sources) {
        if (++controllerWork > 4000000) fail('Excessive cross-track channel-mode controller workload.');
        const target = source.groups.get(channel);
        if (!target) continue;
        for (const queue of target.active.values()) {
          for (let i = queue.head; i < queue.items.length; i++) {
            if (a === 120) close(queue.items[i], tick);
            else release(queue.items[i], channel, tick);
          }
        }
        target.active.clear();
      }
      if (a === 120) releasePedal(channel, tick);
    }
  }
  const tracks = [];
  for (const [index, source] of sources.entries()) {
    if (!source.groups.size && (source.prefix !== null || (source.name && !source.conductor))) {
      source.groups.set(source.prefix ?? 0, { notes: [], active: new Map() });
    }
    for (const [channel, group] of [...source.groups].sort((a, b) => a[0] - b[0])) {
      if (group.active.size) fail(`Unclosed note-on in track ${index + 1}; add matching note-offs before importing.`);
      const notes = [];
      let endTick = source.end;
      for (const note of group.notes) {
        if (note.duration === null) {
          close(note, finalTick);
          warnings.add('Pedal-held released notes were ended at the final end-of-track event.');
        }
        if (note.duration === 0) {
          warnings.add('Zero-length notes were omitted.');
          continue;
        }
        notes.push({ pitch: note.pitch, start: note.start, duration: note.duration, velocity: note.velocity });
        endTick = Math.max(endTick, note.endTick);
      }
      notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      tracks.push({ name: source.name || `Track ${index + 1}`, channel: channel + 1, endBeat: endTick / ppq, notes });
    }
  }
  tempos.sort((a, b) => a.tick - b.tick || a.sequence - b.sequence);
  const map = [{ tick: 0, micros: 500000 }];
  for (const item of tempos) {
    if (map[map.length - 1].tick === item.tick) {
      if (map[map.length - 1].sequence !== undefined && map[map.length - 1].micros !== item.micros) {
        warnings.add('Simultaneous conflicting tempo events use the last event in file order.');
      }
      map[map.length - 1] = item;
    } else map.push(item);
  }
  const tempoChanges = map.map(item => ({ beat: item.tick / ppq, bpm: 60000000 / item.micros }));
  if (new Set(map.map(item => item.micros)).size > 1) {
    warnings.add('Variable tempo map detected; this app uses a single tempo. Beat positions are preserved.');
  }
  if (tracks.length > 16) warnings.add('More than 16 musical tracks: preview and explicitly fit or reject before importing.');
  if (finalTick / ppq > 64) warnings.add('Sequence exceeds 64 beats: preview and explicitly fit or reject before importing.');
  if (tempoChanges.some(item => item.bpm < 40 || item.bpm > 240)) {
    warnings.add('Tempo is outside the app range of 40–240 BPM.');
  }
  return { format, ppq, tempo: tempoChanges[0].bpm, tempoChanges, endBeat: finalTick / ppq,
    tracks, warnings: [...warnings] };
}
