// Runs the speech model away from the page, so it stays usable while a recording is turned into words. asr.js sends the
// model once and then recordings; built to asr/worker.js next to the page, beside ort.js (ONNX Runtime) and transcribe.js.
import * as ort from './ort.js';
import './transcribe.js';
const T = globalThis.VTTranscribe;
let session = null, tokens = null;

export async function load({ wasm, model, names }) {
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm;
  session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  tokens = T.readTokens(names);
}
// x: the recording at 16 kHz; tell(share done) after each part
export async function run(x, tell) {
  const out = [], cuts = T.parts(x);
  for (const [a, b] of cuts) {
    const m = T.features(x.subarray(a, b));
    const r = await session.run({ audio_signal: new ort.Tensor('float32', m.data, [1, T.MELS, m.n]), length: new ort.Tensor('int64', BigInt64Array.from([BigInt(m.n)]), [1]) });
    const lp = r.logprobs; out.push(...T.words(lp.data, lp.dims[1], lp.dims[2], tokens, a / T.FS));
    lp.dispose(); tell(b / x.length);
    await new Promise(ok => setTimeout(ok, 0));
  }
  return out;
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    try {
      if (data.load) { await load(data.load); self.postMessage({ loaded: true }); }
      else self.postMessage({ words: await run(data.x, (done) => self.postMessage({ done })) });
    } catch (e) { self.postMessage({ error: String((e && e.message) || e) }); }
  };
  self.postMessage({ up: true });
}
