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

  // ---------- a whole session: phrases with tone, nudges, and which phrases deserve a clip ----------
  const RES_ZONE = [52, 75], SHOUT_HZ = 300, MAX_PHRASE_S = 10;
  const NUDGE = { needS: 8, keepS: 10, oldS: 120, restS: 180, pitchSlack: 5, res: 47, resNeed: 30, resKeep: 60 };
  const cap = (v, a, b) => Math.max(a, Math.min(b, v));

  class Session {
    // hop: seconds between readings; saved: phrases of a session being continued
    constructor(hop, { focus = 'pitch', phrases = [] } = {}) { this.hop = hop; this.focus = focus; this.phrases = phrases; this.cur = null; this.f = []; this.r = []; this.lastNudge = -Infinity; }
    // one reading at time t: f0 (0 when not voiced), res (0-100 or null), breath, peak (loudest sample). Returns a phrase when one ends.
    push(t, { f0 = 0, res = null, breath = null, peak = 0 }) {
      let out = null;
      if (f0 > 0) {
        if (this.cur && t - this.cur.a > MAX_PHRASE_S) out = this.flush();
        const c = this.cur || (this.cur = { a: t, b: t, f: [], r: [], br: [], peak: 0 });
        c.b = t; c.f.push(f0); if (Number.isFinite(res)) c.r.push(res); if (Number.isFinite(breath)) c.br.push(breath);
        if (f0 <= SHOUT_HZ) { this.f.push([t, f0]); if (Number.isFinite(res)) this.r.push([t, res]); }
      } else if (this.cur && t - this.cur.b > GAP_S) out = this.flush();
      if (this.cur) this.cur.peak = Math.max(this.cur.peak, peak);
      while (this.f.length * this.hop > NUDGE.keepS || (this.f.length && t - this.f[0][0] > NUDGE.oldS)) this.f.shift();
      while (this.r.length > NUDGE.resKeep || (this.r.length && t - this.r[0][0] > NUDGE.oldS)) this.r.shift();
      return out;
    }
    // ends the phrase being spoken (a pause, or the end of the session); null when it was too short to judge
    flush() {
      const c = this.cur; this.cur = null;
      if (!c || c.f.length * this.hop < MIN_VOICED_S) return null;
      const f0 = median(c.f), p = { a: c.a, b: c.b, f0, voiced: c.f.length * this.hop, inb: c.f.filter((v) => v >= BAND[0] && v <= BAND[1]).length / c.f.length,
        res: c.r.length >= 4 ? median(c.r) : null, breath: c.br.length ? median(c.br) : null, shout: f0 > SHOUT_HZ, clip: c.peak > 0.985 };
      this.phrases.push(p); return p;
    }
    rest() { this.f = []; this.r = []; } // forget what was heard lately (after a pause or a nudge)
    // the middle of the last two seconds, for the card
    live(t) {
      const mid = (a, n) => { const v = []; for (let i = a.length - 1; i >= 0 && t - a[i][0] <= LIVE_S * (n > 5 ? 1 : 2); i--) v.push(a[i][1]); return v.length >= n ? median(v) : 0; };
      return { f0: mid(this.f, 0.15 / this.hop), res: mid(this.r, 4) };
    }
    // 'low', 'high' or 'dark' after about 8 seconds of drifting speech, at most once in 3 minutes; else null
    nudge(t) {
      if (this.focus === 'off' || t - this.lastNudge < NUDGE.restS) return null;
      let k = null;
      if (this.focus === 'pitch' && this.f.length * this.hop >= NUDGE.needS) { const m = median(this.f.map((x) => x[1])); k = m < BAND[0] - NUDGE.pitchSlack ? 'low' : m > BAND[1] + NUDGE.pitchSlack ? 'high' : null; }
      if (this.focus === 'resonance' && this.r.length >= NUDGE.resNeed && median(this.r.map((x) => x[1])) < NUDGE.res) k = 'dark';
      if (k) { this.lastNudge = t; this.rest(); }
      return k;
    }
  }

  const usable = (p) => !p.shout && !p.clip && p.voiced >= 0.6 && p.b - p.a >= 1;
  // how good a phrase is as the best clip, or null when it can't be one
  function bestScore(p) {
    if (!usable(p)) return null;
    const out = p.f0 < BAND[0] || p.f0 > BAND[1]; // a phrase in the band always wins, but a low night still has a best phrase
    return (out ? -5 : 0) + p.inb * 0.8 - Math.abs(p.f0 - 226) / 40 + (p.res == null ? -0.2 : cap((p.res - 52) / 20, -1, 1) * 0.7) + Math.min(p.voiced, 3) / 6;
  }
  // how far a phrase was from the goal, or null when it wasn't
  function weakScore(p, focus) {
    if (!usable(p)) return null;
    const pitch = Math.max(BAND[0] - p.f0, p.f0 - BAND[1], 0) / 40, dark = p.res == null ? 0 : cap((RES_ZONE[0] - p.res) / 20, 0, 1.5);
    const v = focus === 'resonance' ? dark + pitch * 0.4 : pitch + dark * 0.4;
    return v > 0.08 ? v + Math.min(p.voiced, 3) / 20 : null;
  }
  const weakKind = (p, focus) => { const low = p.f0 < BAND[0], high = p.f0 > BAND[1], dark = p.res != null && p.res < RES_ZONE[0]; return focus === 'resonance' && dark ? 'dark' : low ? 'low' : high ? 'high' : 'dark'; };

  // The few phrases worth keeping sound for. grab() is only called for a phrase that makes the list.
  class Picks {
    constructor(focus, best = [], weak = [], n = 4) { this.focus = focus; this.best = best; this.weak = weak; this.n = n; }
    offer(p, grab) {
      let clip = null, changed = false;
      for (const [list, score] of [[this.best, bestScore(p)], [this.weak, weakScore(p, this.focus)]]) {
        if (score == null || (list.length >= this.n && score <= list[list.length - 1].score)) continue;
        clip = clip || grab(); if (!clip) return false;
        list.push({ score, p, clip }); list.sort((a, b) => b.score - a.score); list.length = Math.min(list.length, this.n); changed = true;
      }
      return changed;
    }
  }

  function summary(phrases) {
    const calm = phrases.filter((p) => !p.shout), f = calm.map((p) => p.f0), col = (k) => calm.map((p) => p[k]).filter((v) => v != null);
    return { phrases: f.length, talk: phrases.reduce((s, p) => s + (p.b - p.a), 0), usual: median(f), low: f.length ? Math.min(...f) : 0, high: f.length ? Math.max(...f) : 0,
      inBand: f.length ? f.filter((v) => v >= BAND[0] && v <= BAND[1]).length / f.length : 0,
      res: col('res').length >= 3 ? median(col('res')) : null, breath: col('breath').length >= 3 ? median(col('breath')) : null, shouts: phrases.length - calm.length };
  }

  const api = { BAND, RES_ZONE, median, Phrases, place, Session, Picks, bestScore, weakScore, weakKind, summary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VSSES = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
