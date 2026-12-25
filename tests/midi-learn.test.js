import { MidiLearn } from '../midi-learn.js?v=e18144a';

class MockTarget {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  emit(type, event = {}) {
    this[`on${type}`]?.(event);
    for (const handler of [...(this.listeners.get(type) || [])]) handler(event);
  }
  count(type) { return this.listeners.get(type)?.size || 0; }
}

const definition = (target = 'volume', extra = {}) => ({ target, inputId: 'keys', channel: 1, type: 'cc', number: 7, ...extra });
const assert = (condition, message = 'Assertion failed') => { if (!condition) throw new Error(message); };
const equal = (actual, expected) => assert(JSON.stringify(actual) === JSON.stringify(expected), `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);

function fixture(options = {}) {
  const input = Object.assign(new MockTarget(), { id: 'keys', name: 'Keys', type: 'input', state: 'connected' });
  const access = Object.assign(new MockTarget(), { inputs: new Map([[input.id, input]]) });
  const values = [], changes = [], errors = [];
  const engine = new MidiLearn({
    onValue: (target, raw, meta) => values.push({ target, raw, ...meta }),
    onChange: change => changes.push(change),
    onError: error => errors.push(error),
    ...options,
  });
  const send = (data, port = input, timeStamp = 123) => port.emit('midimessage', { data, timeStamp });
  engine.attach(access);
  return { engine, input, access, values, changes, errors, send };
}

export function runMidiLearnTests() {
  const results = [];
  const test = (name, run) => {
    try { run(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.message }); }
  };

  test('CC learning records an exact source and its first value without executing the old target', () => {
    const f = fixture();
    f.engine.setBindings([definition('old')]);
    f.engine.setLearning(true); f.engine.arm('volume'); f.send([0xb0, 7, 95]);
    equal(f.engine.bindings, [definition()]);
    equal(f.values, [{ target: 'volume', raw: 95, type: 'cc', rising: true, learned: true }]);
    assert(f.engine.values.get('volume') === 95 && f.engine.armed === null);
    assert(f.changes.some(change => change.reason === 'binding' && change.replacedTarget === 'old'));
  });

  test('CC performance continues outside Learn and rising tracks threshold transitions', () => {
    const f = fixture(); f.engine.setBindings([definition()]);
    for (const raw of [0, 63, 64, 127, 70, 1, 64]) f.send([0xb0, 7, raw]);
    equal(f.values.map(item => item.rising), [false, false, true, false, false, false, true]);
    assert(f.values.every(item => !item.learned) && !f.engine.learning);
    assert(f.engine.values.get('volume') === 64);
  });

  test('Bindings round-trip as copied definitions without change callbacks', () => {
    const f = fixture(), bindings = [definition()];
    const before = f.changes.length;
    f.engine.setBindings(bindings);
    bindings[0].number = 33; bindings.push(definition('other'));
    equal(f.engine.bindings, [definition()]);
    assert(f.changes.length === before);
    const restored = fixture();
    restored.engine.setBindings(JSON.parse(JSON.stringify(f.engine.bindings)));
    restored.send([0xb0, 7, 42]);
    assert(restored.values[0].raw === 42);
    restored.engine.bindings[0].number = 2;
    assert(f.engine.bindings[0].number === 7);
  });

  test('Learning off disarms while retaining performance; arming requires Learn', () => {
    const f = fixture(); f.engine.setBindings([definition()]);
    f.engine.arm('ignored'); assert(f.engine.armed === null);
    f.engine.setLearning(true); f.engine.arm('new'); f.engine.setLearning(false);
    assert(f.engine.armed === null);
    f.send([0xb0, 7, 80]); assert(f.values[0].target === 'volume' && !f.values[0].learned);
    assert(f.changes.some(change => change.reason === 'arming' && change.target === 'new'));
  });

  test('Unmap clears displayed value and pending arm and permits relearning', () => {
    const f = fixture(); f.engine.setBindings([definition()]); f.send([0xb0, 7, 40]);
    f.engine.setLearning(true); f.engine.arm('volume'); f.engine.unmap('volume');
    assert(!f.engine.values.has('volume') && f.engine.armed === null && !f.engine.bindings.length);
    f.send([0xb0, 7, 50]); assert(f.values.length === 1);
    f.engine.arm('volume'); f.send([0xb1, 10, 0]);
    equal(f.engine.bindings, [definition('volume', { channel: 2, number: 10 })]);
    assert(f.values.at(-1).learned && f.values.at(-1).raw === 0);
  });

  test('Relearning enforces one target per source and one source per target', () => {
    const f = fixture(); f.engine.setBindings([definition('a'), definition('b', { number: 8 })]);
    f.engine.setLearning(true); f.engine.arm('a'); f.send([0xb0, 8, 90]);
    equal(f.engine.bindings, [definition('a', { number: 8 })]);
    f.send([0xb0, 7, 100]); assert(f.values.length === 1);
    f.send([0xb0, 8, 110]); assert(f.values.length === 2 && f.values[1].target === 'a');
    assert(f.changes.some(change => change.replacedTarget === 'b'));
  });

  test('Note releases perform existing mappings but never learn or steal an armed target', () => {
    const f = fixture(); f.engine.setBindings([definition('hit', { type: 'note', number: 36 })]);
    f.engine.setLearning(true); f.engine.arm('new');
    f.send([0x80, 36, 90]); f.send([0x90, 36, 0]);
    assert(f.engine.armed === 'new' && f.engine.bindings.length === 1);
    equal(f.values.map(item => item.raw), [0, 0]);
    assert(f.values.every(item => !item.learned && !item.rising));
    f.send([0x9f, 60, 1]);
    equal(f.engine.bindings[1], definition('new', { channel: 16, type: 'note', number: 60 }));
    assert(f.values.at(-1).rising && f.values.at(-1).learned);
  });

  test('Note velocity and both release encodings produce correct rising edges', () => {
    const f = fixture(); f.engine.setBindings([definition('hit', { type: 'note', number: 36 })]);
    for (const data of [[0x90, 36, 1], [0x90, 36, 127], [0x80, 36, 100], [0x90, 36, 50], [0x90, 36, 0], [0x90, 36, 1]]) f.send(data);
    equal(f.values.map(item => item.raw), [1, 127, 0, 50, 0, 1]);
    equal(f.values.map(item => item.rising), [true, false, false, true, false, true]);
  });

  test('Malformed, system, running-status and unsupported messages cannot learn', () => {
    const f = fixture(); f.engine.setLearning(true); f.engine.arm('volume');
    for (const data of [null, [], [0xb0, 7], [0xb0, 7, 3, 0], [0xb0, 128, 1], [0xb0, 7, 128],
      [0xb0, -1, 4], [0xb0, 7, 1.5], [0xb0, 7, NaN], [432, 7, 1], ['176', 7, 1],
      [0xf8], [0xfe], [0xf0, 7, 0xf7], [0xff, 7, 1], [0xe0, 7, 1], [0xc0, 7, 1], [7, 7, 1]]) f.send(data);
    assert(f.engine.armed === 'volume' && !f.values.length && !f.engine.bindings.length);
    f.send(new Uint8Array([0xb0, 7, 127])); assert(f.values.length === 1);
  });

  test('Source matching distinguishes input, channel, note and CC number', () => {
    const f = fixture(); f.engine.setBindings([definition()]);
    const second = Object.assign(new MockTarget(), { id: 'other', state: 'connected' });
    f.access.inputs.set(second.id, second); f.access.emit('statechange', { port: second });
    f.send([0xb0, 7, 100], second); f.send([0xb1, 7, 100]); f.send([0x90, 7, 100]); f.send([0xb0, 8, 100]);
    assert(!f.values.length); f.send([0xb0, 7, 100]); assert(f.values.length === 1);
  });

  test('Echo filter receives exact input, bytes and timestamp before learn and value execution', () => {
    const calls = [];
    const f = fixture({ shouldIgnore: (...args) => { calls.push(args); return args[1][2] === 99; } });
    f.engine.setBindings([definition()]);
    f.send([0xb0, 7, 99]);
    assert(!f.values.length && !f.engine.values.size);
    f.engine.setLearning(true); f.engine.arm('other');
    const bytes = new Uint8Array([0xb0, 7, 99]); f.send(bytes, f.input, 987);
    assert(f.engine.armed === 'other' && !f.values.length);
    assert(calls[1][0] === f.input && calls[1][1] === bytes && calls[1][2] === 987);
    f.send([0xb0, 7, 100]); assert(f.values[0].rising && f.values[0].learned);
  });

  test('Disconnect reports error, keeps definitions, detaches and reconnects once', () => {
    const f = fixture(); f.engine.setBindings([definition()]); f.send([0xb0, 7, 127]);
    f.input.state = 'disconnected'; f.access.emit('statechange', { port: f.input });
    f.access.emit('statechange', { port: f.input });
    assert(f.errors.length === 1 && /disconnected/.test(f.errors[0].message));
    assert(f.engine.bindings.length === 1 && !f.engine.inputs.size && !f.input.count('midimessage'));
    f.send([0xb0, 7, 50]); assert(f.values.length === 1);
    f.input.state = 'connected'; f.access.emit('statechange', { port: f.input });
    f.send([0xb0, 7, 100]);
    assert(f.values.length === 2 && f.values[1].rising && !f.values[1].learned);
    assert(f.changes.filter(change => change.reason === 'inputs').length === 3);
  });

  test('Hotplug, replacement input objects and repeated attach never duplicate or overwrite handlers', () => {
    const f = fixture(); let outputCalls = 0, otherCalls = 0;
    const outputHandler = () => outputCalls++;
    f.access.onstatechange = outputHandler;
    f.input.addEventListener('midimessage', () => otherCalls++);
    f.engine.setBindings([definition()]);
    f.engine.attach(f.access); f.engine.attach(f.access);
    f.access.emit('statechange', { port: { type: 'output' } });
    assert(f.access.onstatechange === outputHandler && outputCalls === 1 && f.access.count('statechange') === 1);
    f.send([0xb0, 7, 1]); assert(f.values.length === 1 && otherCalls === 1);
    const replacement = Object.assign(new MockTarget(), { id: 'keys', state: 'connected' });
    f.access.inputs.set('keys', replacement);
    f.access.emit('statechange', { port: replacement }); f.engine.attach(f.access);
    f.send([0xb0, 7, 2]); f.send([0xb0, 7, 3], replacement);
    assert(f.values.length === 2 && f.engine.inputs.get('keys') === replacement && replacement.count('midimessage') === 1);
    assert(f.input.count('midimessage') === 1);
  });

  test('Switching access, detach and repeated dispose remove only owned listeners', () => {
    const f = fixture(), next = fixture();
    f.engine.setBindings([definition()]); f.engine.setLearning(true); f.engine.arm('volume');
    const outputHandler = () => {};
    f.access.onstatechange = outputHandler;
    f.engine.attach(next.access);
    assert(!f.input.count('midimessage') && !f.access.count('statechange') && f.access.onstatechange === outputHandler);
    f.send([0xb0, 7, 1]); assert(!f.values.length);
    f.engine.attach(null);
    assert(next.input.count('midimessage') === 1 && !f.engine.inputs.size);
    f.engine.attach(next.access); f.engine.dispose(); f.engine.dispose();
    next.send([0xb0, 7, 10]);
    assert(!f.values.length && !f.engine.learning && f.engine.armed === null && f.engine.bindings.length === 1);
    assert(next.access.count('statechange') === 1);
  });

  test('Invalid persisted definitions report errors and conflicting valid definitions use last wins', () => {
    const f = fixture(), before = f.changes.length;
    const invalid = [null, definition('', {}), definition('x', { inputId: '' }), definition('x', { channel: 0 }),
      definition('x', { channel: 17 }), definition('x', { type: 'pitch' }), definition('x', { number: 128 }),
      definition('x', { number: 1.5 })];
    f.engine.setBindings([...invalid, definition('a'), definition('b'), definition('b', { number: 9, extra: true })]);
    equal(f.engine.bindings, [definition('b', { number: 9 })]);
    assert(f.errors.length === invalid.length && f.changes.length === before);
    f.engine.setBindings(null);
    assert(f.errors.length === invalid.length + 1 && f.engine.bindings.length === 1);
  });

  test('A throwing echo hook reports its error and suppresses mapping and values', () => {
    const error = new Error('Echo filter failed');
    const f = fixture({ shouldIgnore: () => { throw error; } });
    f.engine.setLearning(true); f.engine.arm('volume'); f.send([0xb0, 7, 90]);
    assert(f.errors[0] === error && f.engine.armed === 'volume' && !f.values.length);
  });

  test('Invalid access and listener failures report errors without requesting permissions', () => {
    const f = fixture(); f.engine.attach({});
    assert(f.errors.length === 1 && f.engine.access === f.access);
    const broken = Object.assign(new MockTarget(), { id: 'broken', state: 'connected' });
    broken.addEventListener = () => { throw new Error('Input unavailable'); };
    f.access.inputs.set(broken.id, broken); f.access.emit('statechange', { port: broken });
    assert(f.errors.length === 2 && f.errors[1].message === 'Input unavailable' && !f.engine.inputs.has('broken'));
  });

  return results;
}
