// Main-thread client for the KIIN engine. One AudioContext for the whole suite:
// the host creates the context; instruments connect into engine inputs and the
// host connects the engine output (instruments never touch context.destination).

// import.meta.url carries the ?v=<sha> the publish step adds to this module's URL.
// Derived URLs reuse it so the worklet and .wasm are cache-busted too.
const version = new URL(import.meta.url).search;
const assetUrl = (name) => new URL(name, import.meta.url).href.split('?')[0] + version;

export const MAX_INPUTS = 64;

export async function createEngine(context, { inputs = MAX_INPUTS } = {}) {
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
    processorOptions: { wasmBytes, inputs },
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
    onMeter(fn) { meterListener = fn; },
    get meter() { return last.meter; },
  };
}
