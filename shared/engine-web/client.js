// Main-thread client for the KIIN engine. One AudioContext for the whole suite:
// the host creates the context; instruments connect into engine inputs and the
// host connects the engine output (instruments never touch context.destination).

// import.meta.url carries the ?v=<sha> the publish step adds to this module's URL.
// Derived URLs reuse it so the worklet and .wasm are cache-busted too.
const version = new URL(import.meta.url).search;
const assetUrl = (name) => new URL(name, import.meta.url).href.split('?')[0] + version;

export const MAX_INPUTS = 64;
export { PARAMS, PARAM_INDEX, REVERB_MODES, noteMs } from '../mixer/params.js?v=28e7b81';
import { PARAM_INDEX } from '../mixer/params.js?v=28e7b81';

export async function createEngine(context, { inputs = MAX_INPUTS, params = {}, inputParams = [] } = {}) {
  const [wasmBytes] = await Promise.all([
    fetch(assetUrl('./kiin-engine.wasm')).then((r) => {
      if (!r.ok) throw new Error(`kiin-engine.wasm: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    context.audioWorklet.addModule(assetUrl('./worklet.js')),
  ]);
  const node = new AudioWorkletNode(context, 'kiin-engine', {
    numberOfInputs: inputs,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    processorOptions: {
      wasmBytes, inputs,
      params: Object.entries(params).map(([id, v]) => {
        if (PARAM_INDEX[id] === undefined) throw new RangeError(`Unknown engine parameter ${id}`);
        return [PARAM_INDEX[id], v];
      }),
      // [input, id, value] triples, e.g. [3, 'input.reverbSend', 1]
      inputParams: inputParams.map(([n, id, v]) => [n, PARAM_INDEX[id], v]),
    },
  });
  let meterListener = null;
  const last = { meter: null };
  const ready = new Promise((resolve) => {
    node.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') resolve(m);
      else if (m.type === 'meter') {
        last.meter = m;
        if (meterListener) meterListener(m);
      }
    };
  });
  const info = await ready;
  return {
    node,
    maxInputs: info.maxInputs,
    sampleRate: info.sampleRate,
    // Connect any AudioNode (stereo) to engine input `index`.
    connectSource(source, index, outputIndex = 0) {
      if (index < 0 || index >= info.maxInputs) {
        throw new RangeError(`Engine supports ${info.maxInputs} inputs; input ${index} is out of range`);
      }
      source.connect(node, outputIndex, index);
    },
    disconnectSource(source, index, outputIndex = 0) {
      source.disconnect(node, outputIndex, index);
    },
    connect(destination) { node.connect(destination); },
    setMasterGain(gain) { node.port.postMessage({ type: 'master', gain }); },
    setLoad(n) { node.port.postMessage({ type: 'load', n }); },
    // Effect and master parameters by stable id (see shared/mixer/params.js). Values are clamped by the engine.
    setParam(id, value) {
      const index = PARAM_INDEX[id];
      if (index === undefined) throw new RangeError(`Unknown engine parameter ${id}`);
      node.port.postMessage({ type: 'param', index, value });
    },
    setParams(values) {
      const list = Object.entries(values).map(([id, v]) => {
        if (PARAM_INDEX[id] === undefined) throw new RangeError(`Unknown engine parameter ${id}`);
        return [PARAM_INDEX[id], v];
      });
      node.port.postMessage({ type: 'params', list });
    },
    // Per-input: 'input.level' | 'input.reverbSend' | 'input.delaySend' | 'input.dry'.
    setInputParam(input, id, value) {
      const index = PARAM_INDEX[id];
      if (index === undefined || !id.startsWith('input.')) throw new RangeError(`Unknown input parameter ${id}`);
      node.port.postMessage({ type: 'inputParam', input, index, value });
    },
    onMeter(fn) { meterListener = fn; },
    get meter() { return last.meter; },
  };
}
