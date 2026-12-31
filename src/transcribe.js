// Turning a recording into words with times, on the person's own device: everything around the speech model. The model
// (NVIDIA Parakeet CTC 110M, see THIRD_PARTY_NOTICES) wants 80 mel bands at 100 frames a second and answers with a guess at
// each 80 ms step; this file makes the first and reads the second. No DOM here, so it runs in asr-worker.js and in Node
// (test/transcribe.test.js).
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const FS = 16000, HOP = 160, WIN = 400, NFFT = 512, BINS = NFFT / 2 + 1, MELS = 80;
  const STEP_S = 0.08; // one model step
  const PART_S = 24, PART_MIN_S = 12; // the recording is read in parts this long, cut where it is quietest

  // ---- sound to mel bands (the way NVIDIA NeMo makes them) ----
  const mel = (hz) => (hz < 1000 ? hz * 3 / 200 : 15 + Math.log(hz / 1000) / (Math.log(6.4) / 27));
  const unmel = (m) => (m < 15 ? m * 200 / 3 : 1000 * Math.exp((m - 15) * Math.log(6.4) / 27));
  let bank = null, window_ = null;
  function setup() {
    const top = mel(FS / 2), pts = Array.from({ length: MELS + 2 }, (_, i) => unmel(top * i / (MELS + 1)));
    bank = [];
    for (let b = 0; b < MELS; b++) {
      const [lo, mid, hi] = pts.slice(b, b + 3), from = [], w = [];
      for (let k = 0; k < BINS; k++) {
        const hz = k * FS / NFFT, v = Math.min((hz - lo) / (mid - lo), (hi - hz) / (hi - mid));
        if (v > 0) { from.push(k); w.push(v * 2 / (hi - lo)); }
      }
      bank.push({ from: from[0] || 0, w });
    }
    window_ = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
  }
  function fft(re, im) { // in place, a power of two long
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, h = len >> 1;
      for (let k = 0; k < h; k++) {
        const c = Math.cos(a * k), s = Math.sin(a * k);
        for (let i = k; i < n; i += len) {
          const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c;
          re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y;
        }
      }
    }
  }
  // x at 16 kHz -> { data: Float32Array of MELS rows by n frames, n }, each band evened out over the part
  function features(x) {
    if (!bank) setup();
    const n = Math.floor(x.length / HOP) + 1, data = new Float32Array(MELS * n), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
    const pre = (i) => (i < 0 || i >= x.length ? 0 : i ? x[i] - 0.97 * x[i - 1] : x[0]);
    for (let t = 0; t < n; t++) {
      re.fill(0); im.fill(0);
      const s0 = t * HOP - WIN / 2, pad = (NFFT - WIN) / 2;
      for (let i = 0; i < WIN; i++) re[pad + i] = pre(s0 + i) * window_[i];
      fft(re, im);
      for (let b = 0; b < MELS; b++) {
        const { from, w } = bank[b]; let e = 0;
        for (let k = 0; k < w.length; k++) e += w[k] * (re[from + k] ** 2 + im[from + k] ** 2);
        data[b * n + t] = Math.log(e + 2 ** -24);
      }
    }
    for (let b = 0; b < MELS; b++) {
      const row = data.subarray(b * n, (b + 1) * n); let m = 0, v = 0;
      for (const a of row) m += a / n;
      for (const a of row) v += (a - m) ** 2;
      const sd = Math.sqrt(v / Math.max(1, n - 1)) + 1e-5;
      for (let i = 0; i < n; i++) row[i] = (row[i] - m) / sd;
    }
    return { data, n };
  }

  // ---- long recordings ----
  // [[from, to]] in samples: parts of at most PART_S, cut at the quietest fifth of a second between PART_MIN_S and PART_S.
  function parts(x, fs = FS) {
    const out = [], w = Math.round(fs * 0.05); let a = 0;
    const level = (i) => { let e = 0; for (let k = i; k < Math.min(x.length, i + w); k++) e += x[k] * x[k]; return e; };
    while (x.length - a > PART_S * fs) {
      let best = a + PART_S * fs, low = Infinity;
      const lv = []; for (let i = a + PART_MIN_S * fs; i + w <= a + PART_S * fs; i += w) lv.push([i, level(i)]);
      for (let i = 1; i < lv.length - 2; i++) { const e = lv[i - 1][1] + lv[i][1] + lv[i + 1][1] + lv[i + 2][1]; if (e < low) { low = e; best = lv[i + 1][0]; } }
      out.push([a, best]); a = best;
    }
    if (x.length - a > fs * 0.1) out.push([a, x.length]);
    return out;
  }

  // ---- the model's answer to words ----
  // lp: log-likelihoods, T steps by V tokens (the last token is the blank). tokens: V-1 strings, a leading space starts a word.
  // -> [{ text, a, b (seconds, from t0), sure (0 to 1) }]
  function words(lp, T, V, tokens, t0 = 0) {
    const out = []; let prev = -1, w = null;
    for (let t = 0; t < T; t++) {
      let k = 0, top = -Infinity;
      for (let v = 0; v < V; v++) if (lp[t * V + v] > top) { top = lp[t * V + v]; k = v; }
      const at = t0 + t * STEP_S, p = Math.exp(top);
      if (k === V - 1) { prev = k; continue; }
      if (k === prev) { if (w) w.b = at + STEP_S; continue; }
      prev = k;
      const tok = tokens[k]; if (tok === '<unk>') continue;
      const mark = /^[.,?!;:]+$/.test(tok); // punctuation comes late and has no sound of its own
      if (!w || (tok[0] === ' ' && !mark)) out.push(w = { text: tok.trim(), a: at, b: at + STEP_S, ps: [p] });
      else { w.text += tok.trim(); if (!mark) { w.b = at + STEP_S; w.ps.push(p); } }
    }
    return out.filter(x => /[\p{L}\p{N}]/u.test(x.text)).map(({ text, a, b, ps }) => ({ text, a, b, sure: Math.min(...ps) }));
  }
  // The token list file: "token id" a line, with the mark for a leading space
  function readTokens(txt) {
    const out = [];
    for (const l of txt.split('\n')) { const m = /^(.*) (\d+)\s*$/.exec(l); if (m && m[1] !== '<blk>') out[+m[2]] = m[1].replace(/\u2581/g, ' '); }
    return out;
  }

  const api = { FS, MELS, STEP_S, PART_S, features, parts, words, readTokens };
  if (node) module.exports = api;
  else root.VTTranscribe = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
