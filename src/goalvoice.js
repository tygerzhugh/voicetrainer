// A goal voice: someone else's clip, measured the way a reading is, to hold a reading up against. No DOM here, so
// test/goalvoice.test.js can check it in Node; adding, listing and comparing is in goalvoice-ui.js.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./dsp.js') : root.VTDSP;
  const MAX_S = 90; // how much of a clip is measured and kept
  const fin = (x) => typeof x === 'number' && Number.isFinite(x);
  const semis = (lo, hi) => (fin(lo) && fin(hi) && lo > 0 ? Math.round(120 * Math.log2(hi / lo)) / 10 : null);

  // Measures a clip whose words aren't known. A generator, so the page stays usable: yields the share done, returns
  // { pitch: { mid, p10, p25, p75, p90 } | null, res, resPm, shaky, breath, sibS, sibSh, voiced (seconds) }.
  function* measureSteps(x, fs, every = 200) {
    // one word the app can't know the vowels of: any clear vowel counts, as in Freestyle
    const out = yield* D.analyzeReadingSteps(x, fs, ['?'], [[0, x.length / fs]], {}, every);
    const med = (a, n) => (a.length >= n ? Math.round(D.median(a) * 10) / 10 : null), pool = D.pooledResonance(out.frames), p = out.pitch;
    const q = (v) => Math.round(D.quantile(p, v));
    return {
      pitch: p.length >= 60 ? { mid: q(0.5), p10: q(0.1), p25: q(0.25), p75: q(0.75), p90: q(0.9) } : null,
      res: pool.res != null ? Math.round(pool.res * 10) / 10 : null, resPm: pool.pm, shaky: !!pool.shaky,
      breath: med(out.breath, 30), sibS: med(out.sibs.s, 8), sibSh: med(out.sibs.sh, 8), voiced: Math.round(p.length / 6) / 10,
    };
  }
  // What to be careful about in a measured clip, in plain words, or [] when it looks fine
  function doubts(m) {
    const out = [];
    if (m.pitch && semis(m.pitch.p10, m.pitch.p90) > 14) out.push('The pitch jumps around a lot. Music, singing or a second voice in the clip would do that.');
    if (m.voiced < 3) out.push('There is under 3 seconds of voice in it, so the numbers are a rough guide.');
    if (m.res == null) out.push('Its resonance couldn\'t be read. Background sound or a very high voice can cause that.');
    else if (m.shaky) out.push('Few clear vowels were heard, so its resonance is a rough guide.');
    return out;
  }
  // Where this voice's pitch sits half the time, as a pitch goal: [lo, hi] in Hz, at least 20 Hz wide
  function pitchGoal(m) {
    if (!m.pitch) return null;
    const { mid, p25, p75 } = m.pitch, half = 10;
    return [Math.min(p25, mid - half), Math.max(p75, mid + half)];
  }
  // A saved reading next to a goal voice: [{ key, name, unit, you, goal, diff, same, more: [you, goal] ranges }].
  // same: too close to call, going by how much these numbers wobble between two readings of one voice.
  function compare(rec, m) {
    const P = m.pitch || {}, rows = [
      ['pitch', 'Pitch', ' Hz', rec.pitchMedian, P.mid, 5], ['res', 'Resonance', '', rec.resonance, m.res, 4],
      ['breath', 'Breathiness', '', rec.breath, m.breath, 6], ['melody', 'Pitch movement', ' st', semis(rec.pitchP10, rec.pitchP90), semis(P.p10, P.p90), 1.5],
      ['sibS', 'S brightness', '', rec.sibS, m.sibS, 6]];
    return rows.filter(r => fin(r[3]) || fin(r[4])).map(([key, name, unit, a, b, near]) => {
      const r = key === 'melody' ? (v) => v : Math.round, you = fin(a) ? r(a) : null, goal = fin(b) ? r(b) : null;
      const diff = you != null && goal != null ? Math.round((goal - you) * 10) / 10 : null;
      return { key, name, unit, you, goal, diff, same: diff != null && Math.abs(diff) < near };
    });
  }
  const WORDS = { pitch: ['higher', 'lower'], res: ['brighter', 'darker'], breath: ['airier', 'firmer'], melody: ['more', 'less'], sibS: ['brighter', 'duller'] };
  // "18 Hz higher", said of the goal voice
  function gapText(row) {
    if (row.diff == null) return 'not read in both';
    return row.same ? 'about the same' : `${Math.abs(row.diff)}${row.unit} ${WORDS[row.key][row.diff > 0 ? 0 : 1]}`;
  }
  // What the coach is told: numbers only, never the clip or whose it is
  function forCoach(rec, m) {
    const lines = compare(rec, m).filter(r => r.goal != null).map(r => `${r.name}: goal voice ${r.goal}${r.unit}, them ${r.you != null ? r.you + r.unit : 'not read'} (goal voice is ${gapText(r)})`);
    return lines.concat(doubts(m).length ? ['This clip measured poorly, so lean on it lightly.'] : []).join('\n');
  }
  // The goal voice's line in each word-by-word graph
  const lines = (m) => ({ pitch: m.pitch ? m.pitch.mid : null, res: m.res, breath: m.breath, hiss: m.sibS });

  const api = { MAX_S, measureSteps, doubts, pitchGoal, compare, gapText, forCoach, lines };
  if (node) module.exports = api;
  else root.VTGoal = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
