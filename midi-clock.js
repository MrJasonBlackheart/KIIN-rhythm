export const PPQN = 24;
const WINDOW = 48, MIN_INTERVALS = 12, GAP_MS = 250, LOST_MS = 600, HYSTERESIS = 0.6;
export const MIN_BPM = 40, MAX_BPM = 240;

// Smooths 24 PPQN clock into a BPM estimate. A long gap restarts the window so a
// stopped-and-restarted sender is never averaged with its old tempo.
export class ClockEstimator {
  constructor() { this.reset(); }
  reset() { this.times = []; }
  tick(timestamp) {
    const last = this.times[this.times.length - 1];
    if (last !== undefined && (timestamp - last > GAP_MS || timestamp <= last)) this.times = [];
    this.times.push(timestamp);
    if (this.times.length > WINDOW + 1) this.times.shift();
    return this.bpm;
  }
  // Average over the whole window (first to last tick) so symmetric jitter cancels out.
  get bpm() {
    const count = this.times.length - 1;
    if (count < MIN_INTERVALS) return null;
    return 60000 / ((this.times[count] - this.times[0]) / count * PPQN);
  }
}

// Follows MIDI realtime messages (0xF8 clock, 0xFA start, 0xFB continue, 0xFC stop) from one input.
// Status: off | no-input | waiting | locked | lost | disconnected.
export class MidiClockSync {
  constructor({ onTempo = () => {}, onTransport = () => {}, onChange = () => {}, onError = () => {}, getTempo = () => 0 } = {}) {
    Object.assign(this, { onTempo, onTransport, onChange, onError, getTempo });
    this.enabled = false;
    this.inputId = '';
    this.access = null;
    this.input = null;
    this.bpm = null;
    this.lastTick = null;
    this.status = 'off';
    this.estimator = new ClockEstimator();
    this._handler = event => this._receive(event);
    this._statechange = () => this._sync();
  }

  attach(access) {
    if (access !== this.access) {
      this._release();
      this.access = access;
      if (access) access.addEventListener('statechange', this._statechange);
    }
    this._sync();
  }

  get inputs() { return this.access ? [...this.access.inputs.values()].filter(port => port.state === 'connected') : []; }

  setSource(enabled, inputId = this.inputId) {
    this.enabled = Boolean(enabled);
    this.inputId = inputId || '';
    this._release(true);
    this._sync();
  }

  check(now = performance.now()) {
    if (this.status === 'locked' && now - this.lastTick > LOST_MS) {
      this.estimator.reset();
      this._setStatus('lost');
    }
  }

  dispose() { this._release(); this.access = null; }

  _release(keepAccess = false) {
    if (this.input) this.input.removeEventListener('midimessage', this._handler);
    this.input = null;
    this.estimator.reset();
    this.bpm = null;
    this.lastTick = null;
    if (!keepAccess && this.access) this.access.removeEventListener('statechange', this._statechange);
  }

  _sync() {
    if (!this.enabled) { this._release(true); this._setStatus('off'); return; }
    const available = this.access && this.inputs.find(port => port.id === this.inputId);
    if (this.input && this.input !== available) {
      const name = this.input.name || 'MIDI input';
      this._release(true);
      this._setStatus('disconnected');
      this.onError(new Error(`${name} disconnected. Tempo stays at its last value until the clock returns.`));
      if (!available) return;
    }
    if (!available) { if (this.status !== 'disconnected') this._setStatus('no-input'); return; }
    if (this.input === available) return;
    try {
      available.addEventListener('midimessage', this._handler);
      this.input = available;
      this._setStatus('waiting');
    } catch (error) { this.onError(error); }
  }

  _setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.onChange({ reason: 'status' });
  }

  _receive(event) {
    const data = event.data;
    if (!this.enabled || !data || data.length !== 1) return;
    const timestamp = Number.isFinite(event.timeStamp) ? event.timeStamp : performance.now();
    if (data[0] === 0xf8) {
      this.lastTick = timestamp;
      const bpm = this.estimator.tick(timestamp);
      if (bpm === null) return;
      this.bpm = bpm;
      const target = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
      const wasLocked = this.status === 'locked';
      this._setStatus('locked');
      if (target !== this.getTempo() && Math.abs(bpm - this.getTempo()) > HYSTERESIS) this.onTempo(target, bpm);
      else if (wasLocked && this.status === 'locked') this.onChange({ reason: 'bpm' });
    } else if (data[0] === 0xfa) { this.estimator.reset(); this.onTransport('start'); }
    else if (data[0] === 0xfb) this.onTransport('continue');
    else if (data[0] === 0xfc) this.onTransport('stop');
  }
}
