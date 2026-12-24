import { ClockEstimator, MidiClockSync } from '../midi-clock.js?v=ce3b64b';

class Port {
  constructor(id, name = id) { Object.assign(this, { id, name, state: 'connected', type: 'input' }); this.listeners = new Set(); }
  addEventListener(type, handler) { if (type === 'midimessage') this.listeners.add(handler); }
  removeEventListener(type, handler) { if (type === 'midimessage') this.listeners.delete(handler); }
  send(data, timeStamp) { for (const handler of [...this.listeners]) handler({ data: Uint8Array.from(data), timeStamp }); }
}
class Access {
  constructor(...ports) { this.inputs = new Map(ports.map(port => [port.id, port])); this.handlers = new Set(); }
  addEventListener(type, handler) { if (type === 'statechange') this.handlers.add(handler); }
  removeEventListener(type, handler) { if (type === 'statechange') this.handlers.delete(handler); }
  change(port) { for (const handler of [...this.handlers]) handler({ port }); }
}

const assert = (condition, message = 'Assertion failed') => { if (!condition) throw new Error(message); };
const near = (actual, expected, tolerance, message) => assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} vs ${expected}`);
const sendClock = (port, bpm, count, start = 0, jitter = () => 0) => {
  const interval = 60000 / bpm / 24;
  for (let i = 0; i < count; i++) port.send([0xf8], start + i * interval + jitter(i));
  return start + count * interval;
};

function fixture(tempo = { value: 108 }) {
  const port = new Port('clock', 'Link Bridge'), access = new Access(port);
  const tempos = [], transport = [], errors = [];
  const sync = new MidiClockSync({ getTempo: () => tempo.value, onTempo: value => { tempo.value = value; tempos.push(value); }, onTransport: command => transport.push(command), onError: error => errors.push(error) });
  sync.attach(access);
  return { sync, port, access, tempo, tempos, transport, errors };
}

export function runMidiClockTests() {
  const results = [];
  const test = (name, run) => {
    try { run(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.message }); }
  };

  test('Clock estimator needs half a beat, then smooths jittery 24 PPQN ticks to the true BPM', () => {
    const estimator = new ClockEstimator(), interval = 60000 / 128 / 24;
    let bpm = null;
    for (let i = 0; i < 11; i++) bpm = estimator.tick(i * interval);
    assert(bpm === null, 'Reported a tempo from too few ticks');
    for (let i = 11; i < 96; i++) bpm = estimator.tick(i * interval + (i % 2 ? 2 : -2));
    near(bpm, 128, 0.5, 'Jitter was not smoothed');
  });

  test('Estimator restarts after a gap so an old tempo is not averaged into a new one', () => {
    const estimator = new ClockEstimator();
    const end = sendClock({ send: (data, time) => estimator.tick(time) }, 90, 60);
    for (let i = 0; i < 30; i++) estimator.tick(end + 5000 + i * (60000 / 140 / 24));
    near(estimator.bpm, 140, 0.5, 'Gap kept the old tempo window');
  });

  test('Selected MIDI input drives integer tempo, ignoring other inputs and non-clock messages', () => {
    const f = fixture(), other = new Port('other');
    f.access.inputs.set('other', other); f.access.change(other);
    f.sync.setSource(true, 'clock');
    assert(f.sync.status === 'waiting', 'Did not wait for clock');
    sendClock(other, 150, 60);
    f.port.send([0x90, 60, 100], 1);
    assert(f.tempos.length === 0 && f.sync.status === 'waiting', 'Reacted to the wrong input or a note');
    sendClock(f.port, 132, 60);
    assert(f.sync.status === 'locked' && f.tempo.value === 132, `Did not follow clock: ${f.tempo.value}`);
    near(f.sync.bpm, 132, 0.3, 'Displayed BPM drifted');
  });

  test('Tempo hysteresis avoids re-timing the engine for sub-BPM wobble and clamps to 40-240', () => {
    const f = fixture({ value: 120 });
    f.sync.setSource(true, 'clock');
    sendClock(f.port, 120.4, 80);
    assert(f.tempos.length === 0, 'Wobble within a BPM retimed the engine');
    const fast = fixture({ value: 120 }); fast.sync.setSource(true, 'clock');
    sendClock(fast.port, 400, 80);
    assert(fast.tempo.value === 240, 'Fast clock was not clamped');
  });

  test('Start, Continue and Stop map to transport commands only while MIDI clock is selected', () => {
    const f = fixture();
    f.port.send([0xfa], 0);
    assert(f.transport.length === 0, 'Internal mode obeyed external transport');
    f.sync.setSource(true, 'clock');
    f.port.send([0xfa], 1); f.port.send([0xfb], 2); f.port.send([0xfc], 3);
    assert(f.transport.join() === 'start,continue,stop', f.transport.join());
  });

  test('Lost clock holds tempo and reports it; a returning clock relocks', () => {
    const f = fixture();
    f.sync.setSource(true, 'clock');
    const end = sendClock(f.port, 100, 60);
    f.sync.check(end + 100);
    assert(f.sync.status === 'locked', 'Declared loss too early');
    f.sync.check(end + 1000);
    assert(f.sync.status === 'lost' && f.tempo.value === 100, 'Tempo was not held on loss');
    sendClock(f.port, 100, 40, end + 2000);
    assert(f.sync.status === 'locked', 'Did not relock');
  });

  test('Disconnecting the input is reported, keeps tempo, and reconnecting resumes', () => {
    const f = fixture();
    f.sync.setSource(true, 'clock');
    sendClock(f.port, 110, 60);
    f.port.state = 'disconnected'; f.access.change(f.port);
    assert(f.sync.status === 'disconnected' && f.errors.length === 1 && f.port.listeners.size === 0, 'Disconnect was not handled');
    assert(f.tempo.value === 110, 'Tempo changed on disconnect');
    const back = new Port('clock', 'Link Bridge'); f.access.inputs.set('clock', back); f.access.change(back);
    assert(f.sync.status === 'waiting' && back.listeners.size === 1, 'Did not reattach after reconnect');
  });

  test('Switching back to internal detaches the input and dispose removes listeners', () => {
    const f = fixture();
    f.sync.setSource(true, 'clock');
    assert(f.port.listeners.size === 1 && f.access.handlers.size === 1);
    f.sync.setSource(false);
    assert(f.port.listeners.size === 0 && f.sync.status === 'off', 'Input stayed attached');
    f.sync.setSource(true, 'clock'); f.sync.dispose();
    assert(f.port.listeners.size === 0 && f.access.handlers.size === 0, 'Dispose leaked listeners');
  });

  return results;
}
