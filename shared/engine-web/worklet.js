// AudioWorklet processor hosting the KIIN engine (WebAssembly). Self-contained:
// no imports, so a ?v= suffix on this file's URL is all the cache-busting it needs.
// Real-time rules: process() never allocates, logs or throws.
const METER_HZ = 30;

class KiinEngineProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { wasmBytes, inputs, params, inputParams } = options.processorOptions;
    const instance = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes), {});
    const x = (this.x = instance.exports);
    x.kiin_init(sampleRate);
    this.maxInputs = Math.min(inputs || x.kiin_max_inputs(), x.kiin_max_inputs());
    this.maxFrames = x.kiin_max_frames();
    const mem = x.memory.buffer; // memory never grows (fixed in the build)
    this.inL = [];
    this.inR = [];
    for (let i = 0; i < this.maxInputs; i++) {
      this.inL.push(new Float32Array(mem, x.kiin_input_l(i), this.maxFrames));
      this.inR.push(new Float32Array(mem, x.kiin_input_r(i), this.maxFrames));
    }
    this.outL = new Float32Array(mem, x.kiin_output_l(), this.maxFrames);
    this.outR = new Float32Array(mem, x.kiin_output_r(), this.maxFrames);
    this.meterEvery = Math.max(128, Math.round(sampleRate / METER_HZ));
    this.sinceMeter = 0;
    this.blocks = 0;
    // Initial values applied before the first block: lets an offline render start fully configured.
    for (const [i, v] of params || []) x.kiin_set_param(i | 0, v);
    for (const [n, i, v] of inputParams || []) x.kiin_set_input_param(n | 0, i | 0, v);
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'master') x.kiin_set_master_gain(m.gain);
      else if (m.type === 'param') x.kiin_set_param(m.index | 0, m.value);
      else if (m.type === 'inputParam') x.kiin_set_input_param(m.input | 0, m.index | 0, m.value);
      else if (m.type === 'params') for (const [i, v] of m.list) x.kiin_set_param(i | 0, v);
      else if (m.type === 'load') x.kiin_set_load(m.n | 0);
    };
    this.port.postMessage({ type: 'ready', sampleRate, maxInputs: this.maxInputs });
  }

  process(inputs, outputs) {
    const x = this.x;
    const out = outputs[0];
    const frames = out[0].length;
    if (frames > this.maxFrames) return true;
    for (let i = 0; i < this.maxInputs; i++) {
      const chans = inputs[i];
      if (!chans || chans.length === 0) {
        x.kiin_set_input_active(i, 0);
        continue;
      }
      this.inL[i].set(chans[0]);
      this.inR[i].set(chans.length > 1 ? chans[1] : chans[0]);
      x.kiin_set_input_active(i, 1);
    }
    x.kiin_process(frames);
    out[0].set(this.outL.subarray(0, frames));
    if (out[1]) out[1].set(this.outR.subarray(0, frames));
    this.blocks++;
    this.sinceMeter += frames;
    if (this.sinceMeter >= this.meterEvery) {
      this.sinceMeter = 0;
      x.kiin_take_meter();
      this.port.postMessage({
        type: 'meter',
        peakL: x.kiin_meter_peak_l(), peakR: x.kiin_meter_peak_r(),
        rmsL: x.kiin_meter_rms_l(), rmsR: x.kiin_meter_rms_r(),
        sanitized: x.kiin_sanitized_count(), blocks: this.blocks,
      });
    }
    return true;
  }
}

registerProcessor('kiin-engine', KiinEngineProcessor);
