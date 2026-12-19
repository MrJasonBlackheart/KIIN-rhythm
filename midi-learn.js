const sourceKey = ({ inputId, channel, type, number }) => JSON.stringify([inputId, channel, type, number]);
const validDefinition = item => item && typeof item.target === 'string' && item.target.trim()
  && typeof item.inputId === 'string' && item.inputId
  && Number.isInteger(item.channel) && item.channel >= 1 && item.channel <= 16
  && ['cc', 'note'].includes(item.type) && Number.isInteger(item.number) && item.number >= 0 && item.number <= 127;

// Absolute 7-bit CC and note input only. Attaching a midimessage listener
// implicitly opens a Web MIDI input; permission and output ownership stay outside.
export class MidiLearn {
  constructor({ onValue = () => {}, onChange = () => {}, onError = () => {}, shouldIgnore = () => false, onActivity = () => {} } = {}) {
    Object.assign(this, { onValue, onChange, onError, shouldIgnore, onActivity });
    this.bindings = [];
    this.learning = false;
    this.armed = null;
    this.values = new Map();
    this.inputs = new Map();
    this.access = null;
    this._handlers = new Map();
    this._levels = new Map();
    this._statechange = () => this._syncInputs();
  }

  attach(access) {
    if (access && (!access.inputs || typeof access.inputs.values !== 'function'
      || typeof access.addEventListener !== 'function' || typeof access.removeEventListener !== 'function')) {
      this.onError(new Error('A granted MIDIAccess with input events is required.'));
      return;
    }
    if (access !== this.access) {
      this._detach();
      this.access = access;
      if (access) access.addEventListener('statechange', this._statechange);
    }
    this._syncInputs();
  }

  setBindings(definitions) {
    if (!Array.isArray(definitions)) {
      this.onError(new Error('MIDI bindings must be an array.'));
      return;
    }
    const bindings = [];
    for (const item of definitions) {
      if (!validDefinition(item)) {
        this.onError(new Error('Ignoring an invalid MIDI binding.'));
        continue;
      }
      const { target, inputId, channel, type, number } = item;
      const definition = { target, inputId, channel, type, number };
      // Last definition wins, including conflicting persisted source tuples.
      for (let i = bindings.length - 1; i >= 0; i--) {
        if (bindings[i].target === target || sourceKey(bindings[i]) === sourceKey(definition)) bindings.splice(i, 1);
      }
      bindings.push(definition);
    }
    this.bindings = bindings;
    this.values.clear();
    this._levels.clear();
  }

  setLearning(learning) {
    const next = Boolean(learning);
    if (this.learning === next) return;
    this.learning = next;
    if (!next) this.armed = null;
    this.onChange({ reason: 'learning' });
  }

  arm(target) {
    if (!this.learning || typeof target !== 'string' || !target.trim() || this.armed === target) return;
    this.armed = target;
    this.onChange({ reason: 'arming', target });
  }

  unmap(target) {
    const previousLength = this.bindings.length;
    this.bindings = this.bindings.filter(item => item.target !== target);
    const disarmed = this.armed === target;
    if (disarmed) this.armed = null;
    this.values.delete(target);
    if (disarmed || this.bindings.length !== previousLength) this.onChange({ reason: 'unmap', target });
  }

  dispose() {
    this._detach();
    this.learning = false;
    this.armed = null;
  }

  _detach() {
    if (this.access) this.access.removeEventListener('statechange', this._statechange);
    for (const id of [...this.inputs.keys()]) this._removeInput(id);
    this.access = null;
    this._levels.clear();
  }

  _removeInput(id) {
    this.inputs.get(id).removeEventListener('midimessage', this._handlers.get(id));
    this.inputs.delete(id);
    this._handlers.delete(id);
    for (const key of this._levels.keys()) if (JSON.parse(key)[0] === id) this._levels.delete(key);
  }

  _syncInputs() {
    const available = new Map();
    if (this.access) {
      for (const input of this.access.inputs.values()) {
        if (input.state === 'connected') available.set(input.id, input);
      }
    }
    let changed = false;
    for (const [id, input] of this.inputs) {
      if (available.get(id) === input) continue;
      this._removeInput(id);
      changed = true;
      if (input.state === 'disconnected') this.onError(new Error(`${input.name || 'MIDI input'} disconnected. Its mappings are retained for reconnect.`));
    }
    for (const [id, input] of available) {
      if (this.inputs.has(id)) continue;
      const handler = event => {
        if (this.inputs.get(id) === input && input.state === 'connected') this._receive(input, event);
      };
      try {
        input.addEventListener('midimessage', handler);
        // Some browsers leave a listener-only port closed until it is opened explicitly.
        try { input.open?.()?.catch?.(() => {}); } catch { /* the listener still works on implicitly opened ports */ }
        this.inputs.set(id, input);
        this._handlers.set(id, handler);
        changed = true;
      } catch (error) {
        this.onError(error);
      }
    }
    if (changed) this.onChange({ reason: 'inputs' });
  }

  _receive(input, event) {
    const data = event.data;
    if (!data || !data.length || !Array.from(data).every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) return;
    const [status, number, value] = data;
    if (status >= 0xf8) return; // clock, active sensing and other real-time bytes never carry a control
    try {
      if (this.shouldIgnore(input, data, event.timeStamp)) return;
    } catch (error) {
      this.onError(error);
      return;
    }
    this.onActivity(input, data);
    const kind = status & 0xf0;
    if (data.length !== 3 || ![0x80, 0x90, 0xb0].includes(kind) || number > 127 || value > 127) return;
    const type = kind === 0xb0 ? 'cc' : 'note';
    const raw = kind === 0x80 ? 0 : value;
    const source = { inputId: input.id, channel: (status & 0x0f) + 1, type, number };
    const key = sourceKey(source), previous = this._levels.get(key) || 0;
    this._levels.set(key, raw);
    const rising = type === 'cc' ? previous < 64 && raw >= 64 : previous === 0 && raw > 0;
    const learned = this.learning && this.armed !== null && (type === 'cc' || raw > 0);
    let binding;
    if (learned) {
      const target = this.armed;
      const conflict = this.bindings.find(item => sourceKey(item) === key && item.target !== target);
      this.bindings = this.bindings.filter(item => item.target !== target && sourceKey(item) !== key);
      if (conflict) this.values.delete(conflict.target);
      binding = { target, ...source };
      this.bindings.push(binding);
      this.armed = null;
      this.values.set(target, raw);
      this.onChange({ reason: 'binding', target, ...(conflict ? { replacedTarget: conflict.target } : {}) });
    } else {
      binding = this.bindings.find(item => sourceKey(item) === key);
    }
    if (!binding) return;
    this.values.set(binding.target, raw);
    this.onValue(binding.target, raw, { type, rising, learned: Boolean(learned) });
    this.onChange({ reason: 'value', target: binding.target });
  }
}

// Human-readable summary of a raw MIDI message for the live "last message" display.
export function describeMessage(data) {
  const [status = 0, a = 0, b = 0] = data, channel = (status & 0x0f) + 1;
  switch (status & 0xf0) {
    case 0x80: return `note off ${a} ch ${channel}`;
    case 0x90: return b === 0 ? `note off ${a} ch ${channel}` : `note on ${a} velocity ${b} ch ${channel}`;
    case 0xb0: return `CC ${a} = ${b} ch ${channel}`;
    case 0xe0: return `pitch bend ch ${channel} (not mappable)`;
    case 0xc0: return `program change ${a} ch ${channel} (not mappable)`;
    case 0xa0: case 0xd0: return `pressure ch ${channel} (not mappable)`;
    default: return `message 0x${status.toString(16)} (not mappable)`;
  }
}
