import { eventsInRange, isTrackAudible, VOICES } from './core.js';

const encoder = new TextEncoder();
const ascii = value => [...encoder.encode(value)];
const be16 = value => [(value >> 8) & 255, value & 255];
const be32 = value => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

export function variableLength(value) {
  let bytes = [value & 127];
  while ((value = Math.floor(value / 128))) bytes.unshift((value & 127) | 128);
  return bytes;
}

export function midiMessages(state, events, endBeat) {
  const messages = [];
  for (const event of events) {
    const track = state.tracks.find(track => track.id === event.trackId);
    const channel = track.channel - 1;
    if (event.kind === 'note') {
      messages.push({ time: event.time, data: [0x90 | channel, event.pitch, event.velocity], trackId: track.id, token: event.token, type: 'on', channel, pitch: event.pitch });
      messages.push({ time: Math.min(endBeat, event.time + event.duration), data: [0x80 | channel, event.pitch, 0], trackId: track.id, token: event.token, type: 'off', channel, pitch: event.pitch });
    } else if (event.kind === 'cc') messages.push({ time: event.time, data: [0xb0 | channel, event.number, event.value], trackId: track.id, type: 'control', channel });
    else {
      const value = event.value + 8192;
      messages.push({ time: event.time, data: [0xe0 | channel, value & 127, value >> 7], trackId: track.id, type: 'control', channel });
    }
  }
  return messages.sort((a, b) => a.time - b.time || ({ off: 0, control: 1, on: 2 }[a.type] - { off: 0, control: 1, on: 2 }[b.type]));
}

function chunk(name, data) { return [...ascii(name), ...be32(data.length), ...data]; }

export function encodeMidi(state, bars = state.exportBars, trackId = 'all') {
  if (!Number.isInteger(bars) || bars < 1 || bars > 64) throw new Error('Export length must be 1-64 whole bars.');
  // Explicit track exports are isolated stems, independent of the current audible mix.
  const tracks = state.tracks.filter(track => trackId === 'all' ? isTrackAudible(state, track) : track.id === trackId);
  if (trackId !== 'all' && !tracks.length) throw new Error('Choose a track to export.');
  const end = bars * 4;
  const ppq = 480;
  const tempo = Math.round(60000000 / state.tempo);
  const conductor = chunk('MTrk', [0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8, ...variableLength(end * ppq), 0xff, 0x2f, 0]);
  const active = new Map();
  const rendered = midiMessages(state, eventsInRange(state, 0, end, tracks), end).filter(event => {
    const key = `${event.channel}:${event.pitch}`;
    if (event.type === 'off' && active.get(key) !== event.token) return false;
    if (event.type === 'on') active.set(key, event.token);
    if (event.type === 'off') active.delete(key);
    return true;
  });
  const chunks = tracks.map(track => {
    const name = ascii(VOICES.find(voice => voice.id === track.id).name);
    const data = [0, 0xff, 3, ...variableLength(name.length), ...name];
    let last = 0;
    const events = rendered.filter(event => event.trackId === track.id);
    for (const event of events) {
      const tick = Math.round(event.time * ppq);
      data.push(...variableLength(tick - last), ...event.data);
      last = tick;
    }
    data.push(...variableLength(end * ppq - last), 0xb0 | (track.channel - 1), 64, 0, 0, 0xb0 | (track.channel - 1), 123, 0, 0, 0xe0 | (track.channel - 1), 0, 64, 0, 0xff, 0x2f, 0);
    return chunk('MTrk', data);
  });
  return new Uint8Array([...chunk('MThd', [...be16(1), ...be16(tracks.length + 1), ...be16(ppq)]), ...conductor, ...chunks.flat()]);
}

export function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytes = new ArrayBuffer(44 + frames * channels * 2);
  const view = new DataView(bytes);
  const text = (offset, value) => [...value].forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, bytes.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, frames * channels * 2, true);
  const data = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  let offset = 44;
  const fade = Math.min(Math.floor(buffer.sampleRate * 0.005), frames);
  for (let frame = 0; frame < frames; frame++) {
    const gain = Math.min(1, (frames - frame - 1) / fade);
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, data[channel][frame] * gain));
      view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }
  return bytes;
}

export function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
