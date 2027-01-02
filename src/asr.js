// The speech model that turns recordings into words, from the page's side: fetches it once (asr/ next to the page, made by
// scripts/get-asr.sh), keeps it in this browser, and runs it in a worker. Recordings never leave the device.
(function () {
  const store = window.VTClipStore('voicetrainer-asr');
  const HERE = 'asr/';
  let index, asking = null, engine = null; // engine: a promise of { run(x, tell) }

  // asr/index.json: { id, files: [{ name, bytes }] }, or null where this copy of the page has no model beside it
  function info() {
    return asking || (asking = (/^https?:$/.test(location.protocol) ? fetch(HERE + 'index.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)) : Promise.resolve(null))
      .catch(() => null).then(ix => { index = ix && Array.isArray(ix.files) ? ix : null; if (!index) asking = null; return index; }));
  }
  const keyOf = (f) => `${index.id}/${f.name}`;
  // { state: 'none' | 'get' | 'ready', mb: what is still to be downloaded }
  async function state() {
    if (!(await info())) return { state: 'none', mb: 0 };
    if (engine) return { state: 'ready', mb: 0 };
    const have = new Set((await store.all()).map(f => f.id)), left = index.files.filter(f => !have.has(keyOf(f)));
    return { state: left.length ? 'get' : 'ready', mb: Math.round(left.reduce((a, f) => a + f.bytes, 0) / 1e6) };
  }
  // one file, from this browser or the site; got(bytes) as it arrives
  async function file(f, got) {
    const kept = (await store.all()).find(x => x.id === keyOf(f));
    if (kept) { got(f.bytes); return kept.blob; }
    const r = await fetch(HERE + f.name); if (!r.ok || !r.body) throw new Error('download');
    const rd = r.body.getReader(), bits = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; bits.push(value); n += value.length; got(value.length); }
    if (n !== f.bytes) throw new Error('download');
    const blob = new Blob(bits); await store.put({ id: keyOf(f), blob });
    return blob;
  }
  async function start(tell) {
    if (!(await info())) throw new Error('none');
    for (const x of (await store.all()).slice()) if (!x.id.startsWith(index.id + '/')) await store.remove(x.id); // an older model
    const total = index.files.reduce((a, f) => a + f.bytes, 0), blobs = {}; let n = 0;
    for (const f of index.files) blobs[f.name] = await file(f, (b) => { n += b; tell(n / total); });
    const parts = index.files.filter(f => /^model/.test(f.name)).map(f => blobs[f.name]);
    const load = { wasm: await blobs['ort-wasm.bin'].arrayBuffer(), model: await new Blob(parts).arrayBuffer(), names: await blobs['tokens.txt'].text() };
    tell(null);
    const w = await inWorker(load); worker = !!w;
    return w || inPage(load);
  }
  // null when this browser won't start the worker at all; then the page does the work itself, more jerkily
  function inWorker(load) {
    return new Promise((ok, no) => {
      let w, up = false, job = null;
      const fail = (m) => { if (!up) { if (w) w.terminate(); return ok(null); } engine = null; w.terminate(); const e = new Error(m); if (job) job.no(e); else no(e); };
      try { w = new Worker(new URL(HERE + 'worker.js', location.href), { type: 'module' }); } catch (e) { return ok(null); }
      const slow = setTimeout(() => fail('slow'), 20000);
      w.onerror = (e) => { clearTimeout(slow); fail(e.message || 'worker'); };
      w.onmessage = ({ data: d }) => {
        if (d.up) { up = true; clearTimeout(slow); w.postMessage({ load }, [load.wasm, load.model]); }
        else if (d.loaded) ok({ run: (x, tell) => new Promise((yes, not) => { job = { yes, no: not, tell }; w.postMessage({ x }, [x.buffer]); }) });
        else if (d.done != null) job.tell(d.done);
        else if (d.words) { const j = job; job = null; j.yes(d.words); }
        else if (d.error) fail(d.error);
      };
    });
  }
  let worker = false; // false when the model runs in the page itself, which is too jerky to use live
  async function inPage(load) { const m = await import(new URL(HERE + 'worker.js', location.href).href); await m.load(load); return { run: m.run }; }

  // x: Float32Array at 16 kHz. onLoad(share, or null while starting up), onRun(share). Resolves to [{ text, a, b, sure }]
  let last = Promise.resolve(); // one at a time: the reader listens live while a recording may still be running
  async function transcribe(x, onLoad, onRun) {
    const e = await warm(onLoad), turn = last.then(() => e.run(x, onRun));
    last = turn.catch(() => {});
    return turn;
  }
  // fetch the model if need be and get it ready
  function warm(onLoad) {
    if (!engine) { engine = start(onLoad); engine.catch(() => { engine = null; }); }
    return engine;
  }
  window.VTAsr = { state, transcribe, warm, inWorker: () => worker };
})();
