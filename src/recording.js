// A recording of someone talking, as a marked transcript: lines to read, and where the voice changed. The words come from
// asr.js and are measured like a reading. No DOM here, so test/recording.test.js can check it in Node; the page is recording-ui.js.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./dsp.js') : root.VTDSP, P = node ? require('./passage.js') : root.VTPassage;
  const MAX_S = 600; // how much of a recording is used
  const LINE_MAX = 14, PAUSE_S = 0.8;
  const UNSURE = 0.45; // a word the speech model gave less than this is shown as maybe misheard
  // How far a line's middle has to move before it counts as a change: speech wanders this much by itself, and one
  // word is far too little to go by, so changes are only read from whole lines.
  const TRAITS = { pitch: { name: 'Pitch', up: 'rose', down: 'dropped', by: 2.5, min: 3 }, res: { name: 'Resonance', up: 'got brighter', down: 'got darker', by: 9, min: 4 }, breath: { name: 'Tone', up: 'got airier', down: 'got firmer', by: 11, min: 4 } };
  const apart = (key, a, b) => (key === 'pitch' ? 12 * Math.log2(b / a) : b - a);

  // words: [{ text, a, b }] -> [{ a, b }] by index: sentences, broken at pauses, and at a comma or the longest gap when long
  function lines(words) {
    const out = []; let from = 0;
    const gap = (i) => words[i + 1].a - words[i].b;
    function cut(a, b) {
      if (b - a + 1 <= LINE_MAX) return out.push({ a, b });
      let best = -1, top = -Infinity;
      for (let i = a + 2; i <= b - 3; i++) { const s = gap(i) + (/[,;:]$/.test(words[i].text) ? 0.5 : 0) - Math.abs(i - (a + b) / 2) * 0.01; if (s > top) { top = s; best = i; } }
      cut(a, best); cut(best + 1, b);
    }
    words.forEach((w, i) => { if (i === words.length - 1 || /[.!?]$/.test(w.text) || gap(i) > PAUSE_S) { cut(from, i); from = i + 1; } });
    return out;
  }
  // The middle of each trait over each line, null where too few of its words were read: [{ pitch, res, breath }]
  function levels(rows, ls, lanes) {
    return ls.map(({ a, b }) => Object.fromEntries(lanes.filter(l => TRAITS[l.key]).map(l => {
      const v = rows.slice(a, b + 1).map(r => P.valueOf(r, l.key)).filter(x => x != null);
      return [l.key, v.length >= TRAITS[l.key].min ? Math.round(D.median(v)) : null];
    })));
  }
  // Where the voice changed: a line that sits well away from where that trait last settled. Measuring from the last change
  // rather than the line before also catches a slow drift. -> [{ line, key, from, to, up, on (is the new level on the goal) }]
  function changes(lv, lanes) {
    const out = [];
    for (const l of lanes) {
      const t = TRAITS[l.key]; if (!t) continue;
      const seen = lv.map((x, line) => ({ line, v: x[l.key] })).filter(x => x.v != null);
      // where the voice starts out: the middle of its first three lines, so one odd line can't set the bar
      let at = seen.length ? Math.round(D.median(seen.slice(0, 3).map(x => x.v))) : 0;
      seen.forEach(({ line, v }, i) => {
        const d = apart(l.key, at, v), next = seen[i + 1];
        // it counts when the next line (if there is one) stays there too, or when it is too big to be a wobble
        const holds = !next || Math.sign(apart(l.key, at, next.v)) === Math.sign(d) && Math.abs(apart(l.key, at, next.v)) >= t.by * 0.7;
        if (Math.abs(d) >= t.by * 1.6 || (Math.abs(d) >= t.by && holds)) { out.push({ line, key: l.key, from: at, to: v, up: d > 0, on: l.on(v) }); at = v; }
      });
    }
    return out.sort((x, y) => x.line - y.line);
  }
  const unit = (key) => (key === 'pitch' ? ' Hz' : '');
  // "Pitch dropped, 231 to 188 Hz"
  const say = (c) => `${TRAITS[c.key].name} ${c.up ? TRAITS[c.key].up : TRAITS[c.key].down}, ${c.from} to ${c.to}${unit(c.key)}`;
  // How many measured lines sat on the goal for a trait: { on, of } or null
  function share(lv, lane) { const v = lv.map(x => x[lane.key]).filter(x => x != null); return v.length ? { on: v.filter(lane.on).length, of: v.length } : null; }

  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  // The recording for the coach, line by line with the changes in place
  function forCoach(rows, words, ls, lv, ch) {
    return ls.map(({ a, b }, i) => {
      const x = lv[i], nums = [x.pitch != null ? `${x.pitch} Hz` : 'pitch not read', x.res != null ? `res ${x.res}` : 'no res'].concat(x.breath != null ? [`breath ${x.breath}`] : []);
      const here = ch.filter(c => c.line === i).map(say);
      return `${clock(words[a].a)} "${rows.slice(a, b + 1).map(r => r.text).join(' ')}" | ${nums.join(' | ')}${here.length ? ` | CHANGE: ${here.join('; ')}` : ''}`;
    }).join('\n');
  }

  const api = { MAX_S, UNSURE, lines, levels, changes, say, share, clock, forCoach };
  if (node) module.exports = api;
  else root.VTRecording = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
