/* Pitch readings -> phrases. Pure, no DOM: runs in the page and in Node (tests). */
(function (root) {
  'use strict';
  const BAND = [200, 252]; // the goal band, Hz
  const GAP_S = 0.6, MIN_VOICED_S = 0.3, LIVE_S = 2;
  const median = (a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0; };

  class Phrases {
    constructor(hopS) { this.hop = hopS; this.list = []; this.cur = []; this.start = 0; this.last = -Infinity; this.recent = []; this.voiced = 0; }
    push(t, f0) {
      if (f0 > 0) {
        if (!this.cur.length) this.start = t;
        this.cur.push(f0); this.last = t; this.voiced += this.hop;
        this.recent.push([t, f0]);
      } else if (this.cur.length && t - this.last > GAP_S) this.close();
      while (this.recent.length && t - this.recent[0][0] > LIVE_S) this.recent.shift();
    }
    close() {
      if (this.cur.length * this.hop >= MIN_VOICED_S) this.list.push({ a: this.start, b: this.last, f0: median(this.cur) });
      this.cur = [];
    }
    // the middle of the last two seconds of voice, or 0 while quiet
    live() { return this.recent.length * this.hop >= 0.15 ? median(this.recent.map((r) => r[1])) : 0; }
    summary() {
      this.close();
      const f = this.list.map((p) => p.f0);
      return { phrases: f.length, voiced: this.voiced, usual: median(f), low: f.length ? Math.min(...f) : 0, high: f.length ? Math.max(...f) : 0,
        inBand: f.length ? f.filter((v) => v >= BAND[0] && v <= BAND[1]).length / f.length : 0 };
    }
  }
  const place = (f0) => (!f0 ? 'quiet' : f0 < BAND[0] ? 'low' : f0 > BAND[1] ? 'high' : 'in');

  const api = { BAND, median, Phrases, place };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VSSES = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
