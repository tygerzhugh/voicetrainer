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
  // The traits compared: [key, name, unit, how much the number wobbles between two readings of one voice]
  const TRAITS = [['pitch', 'Pitch', ' Hz', 5], ['res', 'Resonance', '', 4], ['breath', 'Breathiness', '', 6], ['melody', 'Pitch movement', ' st', 1.5], ['sibS', 'S brightness', '', 6]];
  const ofVoice = (m) => { const P = m.pitch || {}; return { pitch: P.mid, res: m.res, breath: m.breath, melody: semis(P.p10, P.p90), sibS: m.sibS }; };
  const ofReading = (rec) => ({ pitch: rec.pitchMedian, res: rec.resonance, breath: rec.breath, melody: semis(rec.pitchP10, rec.pitchP90), sibS: rec.sibS });
  const tidy = (key, v) => (!fin(v) ? null : key === 'melody' ? v : Math.round(v));

  // Several goal voices as one: the middle voice of each trait, with span = { trait: [lowest, highest] } where at least
  // two of them were read. Usable wherever one goal voice is.
  function zone(ms) {
    ms = ms.filter(m => m.pitch);
    if (ms.length < 2) return null;
    const mid = (get) => { const v = ms.map(get).filter(fin); return v.length ? Math.round(D.quantile(v, 0.5) * 10) / 10 : null; };
    const pitch = {}, span = {}, all = ms.map(ofVoice);
    for (const k of ['p10', 'p25', 'mid', 'p75', 'p90']) pitch[k] = Math.round(mid(m => m.pitch[k]));
    for (const [key] of TRAITS) { const v = all.map(a => tidy(key, a[key])).filter(fin); if (v.length > 1) span[key] = [Math.min(...v), Math.max(...v)]; }
    return {
      pitch, span, voices: ms.length, res: mid(m => m.res), resPm: mid(m => m.resPm), breath: mid(m => m.breath), sibS: mid(m => m.sibS), sibSh: mid(m => m.sibSh),
      shaky: ms.some(m => m.shaky), voiced: Math.min(...ms.map(m => m.voiced)),
    };
  }
  // Each trait of a zone: [{ key, name, unit, span, close }]. close: the voices sit within the usual wobble of each other,
  // so it is something they share; a wide one says there is more than one way to do it.
  const zoneRows = (z) => TRAITS.filter(([key]) => z.span[key]).map(([key, name, unit, near]) => ({ key, name, unit, span: z.span[key], close: z.span[key][1] - z.span[key][0] <= near * 2 }));

  // A saved reading next to a goal voice or a zone: [{ key, name, unit, you, goal, span, diff, same, inside }].
  // same: too close to call. inside: in the zone; outside it, diff is the way to its nearest edge.
  function compare(rec, m) {
    const mine = ofReading(rec), theirs = ofVoice(m);
    return TRAITS.filter(([key]) => fin(mine[key]) || fin(theirs[key])).map(([key, name, unit, near]) => {
      const you = tidy(key, mine[key]), goal = tidy(key, theirs[key]), span = (m.span && m.span[key]) || null;
      const aim = span && you != null ? Math.min(span[1], Math.max(span[0], you)) : goal;
      const diff = you != null && aim != null ? Math.round((aim - you) * 10) / 10 : null;
      return { key, name, unit, you, goal, span, diff, same: diff != null && Math.abs(diff) < near, inside: !!span && diff === 0 };
    });
  }
  // "220 Hz", or "205-240 Hz" for a zone
  const goalText = (row) => (row.goal == null ? '–' : (row.span && row.span[0] !== row.span[1] ? row.span.join('-') : row.goal) + row.unit);
  const WORDS = { pitch: ['higher', 'lower'], res: ['brighter', 'darker'], breath: ['airier', 'firmer'], melody: ['more', 'less'], sibS: ['brighter', 'duller'] };
  // "18 Hz higher", said of the goal voice or the zone's nearest edge
  function gapText(row) {
    if (row.diff == null) return 'not read in both';
    if (row.span && row.same) return row.inside ? 'you\'re in it' : 'very close';
    return row.same ? 'about the same' : `${Math.abs(row.diff)}${row.unit} ${WORDS[row.key][row.diff > 0 ? 0 : 1]}`;
  }
  // What the coach is told: numbers only, never the clip or whose it is
  function forCoach(rec, m) {
    if (m.span) {
      const wide = zoneRows(m).filter(r => !r.close).map(r => r.name.toLowerCase());
      return [`This is a zone across ${m.voices} voices they like, lowest to highest.`,
        ...compare(rec, m).filter(r => r.goal != null).map(r => `${r.name}: zone ${goalText(r)}, them ${r.you != null ? r.you + r.unit : 'not read'} (${r.you == null ? 'no comparison' : r.same ? (r.inside ? 'inside the zone' : 'at its edge') : `the nearest edge is ${gapText(r)}`})`),
        ...(wide.length ? [`The voices differ a lot in ${wide.join(', ')}, so there is no single target there.`] : []),
        ...(doubts(m).length ? ['At least one clip measured poorly, so lean on it lightly.'] : [])].join('\n');
    }
    const lines = compare(rec, m).filter(r => r.goal != null).map(r => `${r.name}: goal voice ${r.goal}${r.unit}, them ${r.you != null ? r.you + r.unit : 'not read'} (goal voice is ${gapText(r)})`);
    return lines.concat(doubts(m).length ? ['This clip measured poorly, so lean on it lightly.'] : []).join('\n');
  }
  // The goal voice's line in each word-by-word graph
  const lines = (m) => ({ pitch: m.pitch ? m.pitch.mid : null, res: m.res, breath: m.breath, hiss: m.sibS });

  const api = { MAX_S, measureSteps, doubts, pitchGoal, zone, zoneRows, compare, goalText, gapText, forCoach, lines };
  if (node) module.exports = api;
  else root.VTGoal = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
