// "Follow my voice": which word of the passage you are on, worked out live from the sound of the words.
// The passage becomes a chain of rough sound classes (dsp.js soundClasses: voiced, hiss, rasp, stop), the same chain the
// finished reading is lined up with (alignByClass), and every frame moves the chance of being at each point of it. So a
// missed or extra syllable costs a little instead of shifting everything after it, and a pause says "a phrase ends here"
// without naming which. No words are recognised: nothing leaves the page and nothing has to load.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./dsp.js') : root.VTDSP;
  const LP = 9, NEG = -1e30;
  const STEP_MS = 1000 / 60; // the class lengths are in frames at 60 a second; a faster screen is thinned to that
  const BACK = 15, AHEAD = 20; // words around the current one that are considered

  class VoiceFollower {
    constructor(words, opt = {}) {
      this.o = Object.assign({ jump: 25, lead: 2, hold: 3, tail: 3.5 }, opt);
      this.words = words;
      const punct = words.map(w => (/[.!?]["'”’)]*$/.test(w) ? 2 : /[;:,]["'”’)]*$/.test(w) ? 1 : 0));
      this.segs = []; this.W = [];
      let n = 0;
      words.forEach((w, wi) => {
        const first = this.segs.length;
        for (const g of D.soundClasses(w)) {
          const c = D.CLASS_DUR[g.c], min = g.c === 'V' ? c.min + g.n : c.min;
          const L = Math.min(c.max, Math.max(min + 2, Math.round(c.per * (g.c === 'V' ? Math.sqrt(g.n) : 1)) + 2));
          this.segs.push({ c: g.c, w: wi, at: n, L, min, over: c.over, skip: g.c !== 'V' }); n += L;
        }
        this.W.push({ first, last: this.segs.length - 1, at: this.segs[first] ? this.segs[first].at : n, P: n, G: n + LP, punct: punct[wi], run: punct[wi] === 2 ? -2 : punct[wi] === 1 ? -0.8 : 0 });
        n += LP + 1;
      });
      this.START = n; this.N = n + 1;
      this.prev = new Float64Array(this.N).fill(NEG); this.cur = new Float64Array(this.N).fill(NEG);
      this.reset(0);
    }
    // start (again) just before word i
    reset(i) {
      this.idx = i; this.from = i; this.prev.fill(NEG); this.cur.fill(NEG); this.prev[this.START] = 0; this.next = null; this.cand = -1; this.lead = 0; this.done = false; this.lastScore = 0; this.spoke = 0;
    }
    // one analyser frame; returns the word you are on
    push(fr, tMs) {
      if (!this.words.length) return this.idx;
      if (this.next == null || tMs - this.next > 1000) this.next = tMs;
      let k = fr.kind === 'voiced' ? 'v' : fr.kind === 'fricative' ? 's' : fr.kind === 'silence' ? '.' : 'o';
      while (tMs >= this.next) { this.step(k); this.next += STEP_MS; }
      return this.idx;
    }
    step(k) {
      const { prev, cur, segs, W, START } = this, F = D.CLASS_FIT, fit = (c) => F[c][k];
      const lo = Math.max(0, this.idx - BACK), hi = Math.min(W.length - 1, this.idx + AHEAD);
      const eP = fit('P'), eG = fit('G');
      let top = NEG;
      const best = (s, v) => { if (v > cur[s]) cur[s] = v; };
      const exit = (g, extra) => { let m = NEG; for (let i = g.min - 1; i < g.L; i++) m = Math.max(m, prev[g.at + i]); return m + extra; };
      for (let s = W[lo].at, e = W[hi].G; s <= e; s++) cur[s] = NEG;
      cur[START] = prev[START] + Math.max(eP, eG);
      if (k === 'v' || k === 's') this.spoke++;
      for (let w = lo; w <= hi; w++) {
        const X = W[w], U = w > lo ? W[w - 1] : null;
        // the best way into this word: from the one before (straight on, after its pause or after some noise), or from the start
        let into = w === this.from ? prev[START] : NEG;
        if (U) {
          const last = segs[U.last];
          into = Math.max(into, exit(last, U.run), last.skip && U.last > U.first ? exit(segs[U.last - 1], U.run - 0.7) : NEG, prev[U.G] - 0.5, prev[U.P + LP - 1]);
          for (let i = 0; i < LP - 1; i++) into = Math.max(into, prev[U.P + i] + U.run);
        }
        // a word left out: over the one before, at a price
        if (w - 2 >= lo) into = Math.max(into, prev[W[w - 2].P + LP - 1] - this.o.jump, prev[W[w - 2].G] - this.o.jump);
        for (let g = X.first; g <= X.last; g++) {
          const S = segs[g], e = fit(S.c);
          let v = g === X.first ? into : exit(segs[g - 1], 0);
          if (g === X.first + 1 && segs[X.first].skip) v = Math.max(v, into - 0.7);
          if (g > X.first + 1 && segs[g - 1].skip) v = Math.max(v, exit(segs[g - 2], -0.7));
          cur[S.at] = Math.max(cur[S.at], v + e);
          for (let i = 1; i < S.L; i++) cur[S.at + i] = prev[S.at + i - 1] + e;
          best(S.at + S.L - 1, prev[S.at + S.L - 1] + e - S.over);
        }
        const last = segs[X.last], out = Math.max(exit(last, 0), last.skip && X.last > X.first ? exit(segs[X.last - 1], -0.7) : NEG);
        cur[X.P] = out + eP - (X.punct ? 0 : 0.3);
        for (let i = 1; i < LP; i++) cur[X.P + i] = prev[X.P + i - 1] + eP - (i === LP - 1 && !X.punct ? 1.5 : 0);
        best(X.P + LP - 1, prev[X.P + LP - 1] + eP);
        cur[X.G] = Math.max(out + eG - 3, prev[X.G] + eG);
      }
      // the most likely word now; a pause or noise still belongs to the word before it
      const sc = this.sc || (this.sc = []); let b = -1; top = cur[START];
      for (let w = lo; w <= hi; w++) {
        let m = NEG; for (let s = W[w].at, e = W[w].G; s <= e; s++) if (cur[s] > m) m = cur[s];
        sc[w] = m; if (m > top) { top = m; b = w; }
      }
      // move once the new place has been the better one for a few frames, sooner when it is clearly better; back only when sure
      if (b >= 0 && b !== this.idx) {
        const gain = top - Math.max(sc[this.idx], cur[START]), need = b > this.idx ? (b === this.idx + 1 ? 0 : this.o.lead) : this.o.lead + 2;
        this.lead = b === this.cand || (b > this.idx && this.cand > this.idx) ? this.lead + 1 : 1; this.cand = b;
        if (gain >= need && this.lead >= this.o.hold) { this.idx = b; this.lead = 0; this.cand = -1; }
      } else { this.lead = 0; this.cand = -1; }
      const end = W[W.length - 1];
      this.done = this.idx === W.length - 1 && cur[end.P + LP - 1] >= top - this.o.tail;
      for (let s = 0; s < this.N; s++) if (cur[s] > NEG / 2) cur[s] -= top; // keep the numbers small
      for (let s = W[lo].at - 1; s >= 0 && s > W[lo].at - 400; s--) cur[s] = NEG;
      this.prev = cur; this.cur = prev;
    }
  }
  // Between two looks by the speech model: on from the last word it placed, at the pace you have been reading at. Only time
  // with sound counts, and a full stop is waited at until you pause, so a breath holds the highlight still.
  const PAUSE_MS = 200, FAR = 8;
  class PaceFollower {
    constructor(words, opt = {}) {
      this.words = words; this.w = words.map(D.wordWeight); this.sylMs = opt.sylMs || 200; this.log = []; this.before = [0];
      this.w.forEach((x, i) => this.before.push(this.before[i] + x));
      this.stop = words.map(w => (/[.!?]["'”’)]*$/.test(w) ? 2 : /[;:,]["'”’)]*$/.test(w) ? 1 : 0));
      this.reset(0);
    }
    // from word i, as if nothing had been said yet
    reset(i) { this.idx = this.from = i; this.pos = this.before[i]; this.quiet = 1e3; this.loud = 0; this.mark = null; }
    push(fr, tMs) {
      const dt = this.last == null ? 16 : Math.min(100, Math.max(0, tMs - this.last)); this.last = tMs;
      const f = [tMs, dt, fr.kind === 'silence' ? 0 : fr.kind === 'voiced' ? 2 : 1];
      this.log.push(f); if (this.log.length > 900) this.log.splice(0, 300);
      this.step(f); return this.show();
    }
    step([, dt, on]) {
      // before the first word is heard only a held voice starts the clock: a click or the room doesn't
      if (this.loud < 80) { this.loud = on === 2 ? this.loud + dt : 0; if (this.loud < 80) return; this.pos += this.loud / this.sylMs; this.quiet = 0; return; }
      if (!on) { const was = this.quiet; this.quiet += dt; if (was < PAUSE_MS && this.quiet >= PAUSE_MS) this.pause(); return; }
      this.quiet = 0;
      const i = this.at(this.pos), end = this.before[i + 1];
      let to = this.pos + dt / this.sylMs;
      if (this.stop[i] === 2 && to >= end) to = Math.max(this.pos, end - 0.01);
      this.pos = Math.min(to, this.before[Math.min(this.words.length, this.from + FAR)] - 0.01);
    }
    // a pause close to a comma or full stop: that is where you are
    pause() {
      const i = this.at(this.pos);
      for (const j of [i, i - 1, i + 1]) {
        if (!this.stop[j] || j < this.from) continue;
        const off = this.pos - this.before[j + 1]; if (off > 2 || off < -3) continue;
        this.pos = this.before[j + 1]; return;
      }
    }
    at(pos) { let i = this.from; while (i < this.words.length - 1 && this.before[i + 1] <= pos) i++; return i; }
    show() { this.idx = this.at(this.pos); return this.idx; }
    // the speech model heard word i begin at tMs: go by that, and by what came after it
    anchor(i, tMs) {
      const m = this.mark, sound = (a, b) => this.log.reduce((x, [t, d, on]) => x + (on && t > a && t <= b ? d : 0), 0);
      if (m && i >= m.i + 2 && i - m.i < 15 && tMs > m.t) { // how long your syllables last, learned as you go
        const per = sound(m.t, tMs) / (this.before[i] - this.before[m.i]);
        if (per > 60 && per < 700) this.sylMs += 0.35 * (Math.min(420, Math.max(110, per)) - this.sylMs);
        this.mark = { i, t: tMs };
      } else if (!m || i < m.i) this.mark = { i, t: tMs };
      this.from = i; this.pos = this.before[i]; this.quiet = 0; this.loud = 80;
      for (const f of this.log) if (f[0] > tMs) this.step(f);
      return this.show();
    }
  }

  // Where in the passage the last few words heard are. heard: [{ text, a (ms) }], from the speech model; at: the word the
  // highlight is on. Looks from a line back (people repeat themselves) to a couple of lines on, and wants two words in a row
  // that fit, or one right where it is expected. -> { i, a: when word i began } or null
  const ACROSS = 30, BEHIND = 16;
  const EDGE_MS = 200; // the newest word is heard a little early, for want of what comes after it
  const little = (w) => w.length <= 3;
  function locate(script, heard, at) {
    const H = heard.map(h => D.normWord(h.text)), lo = Math.max(0, at - BEHIND), hi = Math.min(script.length, at + ACROSS), n = hi - lo, m = H.length;
    const S = script.slice(lo, hi), cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), hits = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
    let best = null;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const same = S[i - 1] && D.sameWord(S[i - 1], H[j - 1]), d = cost[i - 1][j - 1] + (same ? (little(S[i - 1]) ? 1 : 2) : -1), u = cost[i - 1][j] - 1, l = cost[i][j - 1] - 1;
      const v = Math.max(0, d, u, l); cost[i][j] = v;
      hits[i][j] = !v ? 0 : v === d ? hits[i - 1][j - 1] + (same ? 1 : 0) : v === u ? hits[i - 1][j] : hits[i][j - 1];
      if (!same || v !== d) continue;
      const w = lo + i - 1, off = w - at, near = off >= -1 && off <= 3;
      if (!(hits[i][j] >= 2 && v >= 3) && !(near && v >= (at < 2 ? 1 : 2))) continue;
      // later words say more about now; far jumps need more behind them
      const score = v - 0.8 * (m - j) - (off < -1 ? 0.25 * -off : off > 6 ? 0.15 * (off - 6) : 0);
      if (!best || score > best.score) best = { i: w, a: heard[j - 1].a + (j === m ? EDGE_MS : 0), score };
    }
    return best && best.score > 0 ? { i: best.i, a: best.a } : null;
  }
  const api = { VoiceFollower, PaceFollower, locate };
  if (node) module.exports = api; else root.VTFollow = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
