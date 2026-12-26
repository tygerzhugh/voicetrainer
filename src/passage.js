// The numbers behind "Word by word": what each word's four graphs show, the best moments of a reading, and what a picked
// stretch measured. No DOM here, so test/passage.test.js can check it in Node; the drawing is in passage-ui.js.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./dsp.js') : root.VTDSP, C = node ? require('./coach.js') : root.VTCoach;
  const BEST_MIN = 3, BEST_MAX = 8; // words in a best moment
  const BEST_SHARE = 0.75; // how much of what was read in it has to be on the goal

  // o: { goal: 'fem' | 'masc', pitch: [lo, hi] Hz, res: [lo, hi], breath: [lo, hi] }
  // The four graphs, top to bottom. on(v): on the goal the way the rest of the app counts it, so past the far end of the
  // pitch or resonance band is fine. at(v): height in the lane, 0 to 1.
  function lanes(o) {
    const fem = o.goal !== 'masc', lin = (a, b) => (v) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    // pitch in semitones, with room on both sides of the band for a voice on its way there
    const p0 = Math.log2(o.pitch[0] / (fem ? 1.4 : 1.2)), p1 = Math.log2(o.pitch[1] * (fem ? 1.2 : 1.4)), pl = lin(p0, p1);
    const side = ([lo, hi]) => (v) => (fem ? v >= lo : v <= hi);
    // the scores are drawn from 15 to 90, where voices sit; anything further out rests on the edge
    const score = lin(15, 90);
    return [
      { key: 'pitch', name: 'Pitch', tag: 'Pitch', unit: ' Hz', band: o.pitch, on: side(o.pitch), at: (v) => pl(Math.log2(v)) },
      { key: 'res', name: 'Resonance', tag: 'Resonance', unit: '', band: o.res, on: side(o.res), at: score },
      { key: 'breath', name: 'Breathiness', tag: 'Breathiness', unit: '', band: o.breath, on: (v) => v >= o.breath[0] && v <= o.breath[1], at: score },
      { key: 'hiss', name: 'S brightness', tag: 'S, sh', unit: '', band: o.res, on: side(o.res), at: score },
    ];
  }
  // A word's value in a lane, or null for a gap: skipped words and likely octave slips count as gaps
  const valueOf = (row, key) => (row.gone || (key === 'pitch' && row.slip) || row[key] == null ? null : row[key]);

  // The stretches that went best: runs of 3 to 8 words inside one phrase where most of what was read (pitch and
  // resonance) is on the goal. Both have to have been read at least twice, so silence never counts as success.
  // avoid: [{ a, b }] stretches already marked to work on. Returns [{ a, b, on, of }], best first, never overlapping.
  function bestSpots(rows, ls, avoid = [], n = 3) {
    const use = ls.filter(l => l.key === 'pitch' || l.key === 'res'), all = [];
    const hit = (x, y) => x.a <= y.b && x.b >= y.a;
    const words = rows.map(r => ({ p: valueOf(r, 'pitch'), r: valueOf(r, 'res') }));
    for (const ph of D.readingPhrases(rows.map(r => r.text), words)) {
      for (let a = ph.a; a <= ph.b; a++) for (let b = a + BEST_MIN - 1; b <= Math.min(ph.b, a + BEST_MAX - 1); b++) {
        const sp = { a, b, on: 0, of: 0 };
        let enough = true;
        for (const l of use) {
          const v = rows.slice(a, b + 1).map(r => valueOf(r, l.key)).filter(x => x != null);
          if (v.length < 2) enough = false;
          sp.of += v.length; sp.on += v.filter(l.on).length;
        }
        if (enough && sp.on / sp.of >= BEST_SHARE && !rows.slice(a, b + 1).some(r => r.gone) && !avoid.some(x => hit(x, sp))) all.push(sp);
      }
    }
    // on-goal readings, less twice the ones that weren't, so a longer stretch wins only while it stays good
    const score = (s) => s.on - 2 * (s.of - s.on);
    all.sort((x, y) => score(y) - score(x) || (x.b - x.a) - (y.b - y.a) || x.a - y.a);
    const out = [];
    for (const s of all) if (out.length < n && !out.some(x => hit(x, s))) out.push(s);
    return out;
  }
  // The middle value of each lane over words a to b: { pitch, res, breath, hiss }, null where nothing was read
  function partStats(rows, ls, a, b) {
    return Object.fromEntries(ls.map(l => {
      const v = rows.slice(a, b + 1).map(r => valueOf(r, l.key)).filter(x => x != null);
      return [l.key, v.length ? Math.round(D.median(v)) : null];
    }));
  }
  const quote = (rows, a, b) => rows.slice(a, b + 1).map(r => r.text).join(' ').replace(/^["'“(]+|[.,;:!?"'”)]+$/g, '');
  // Every word of a reading, as the graphs need it (text keeps its punctuation; word is bare)
  const rowsOf = (rec) => C.wordRows(rec).map((r, i) => Object.assign(r, { text: rec.byWord[i][0] }));

  const api = { lanes, valueOf, bestSpots, partStats, quote, rowsOf, BEST_MIN, BEST_MAX, BEST_SHARE };
  if (node) module.exports = api;
  else root.VTPassage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
