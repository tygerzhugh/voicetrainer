// Line by line: a passage as a ladder of small goals. Cuts a text into lines short enough for one breath, a line into words
// and pairs, and says whether a try was on the goal for what you chose to count (pitch, resonance, or both at once).
// Pure text and numbers, no page; the reader in app.js shows it. Tested in test/ladder.test.js
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./dsp.js') : root.VTDSP;
  const LINE_MAX = 11, LINE_MIN = 3;
  const bare = (t) => String(t).replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
  const ends = (t) => /[.!?]["'”’)\]]*$/.test(t), comma = (t) => /[,;:]["'”’)\]]*$/.test(t);

  // [{ a, b }] word ranges: a sentence each, and a long sentence cut where its commas are, or else before a little word
  // near the middle ("... raindrops | in the air")
  function lines(texts) {
    const out = [];
    const cut = (a, b) => {
      if (b - a + 1 <= LINE_MAX) return out.push({ a, b });
      const mid = (a + b) / 2; let at = -1, best = Infinity;
      for (let i = a + LINE_MIN - 1; i <= b - LINE_MIN; i++) {
        const c = Math.abs(i + 0.5 - mid) + (comma(texts[i]) ? 0 : D.isFnWord(bare(texts[i + 1])) && !D.isFnWord(bare(texts[i])) ? 4 : 9);
        if (c < best) { best = c; at = i; }
      }
      cut(a, at); cut(at + 1, b);
    };
    let a = 0;
    texts.forEach((t, i) => { if (ends(t) || i === texts.length - 1) { cut(a, i); a = i + 1; } });
    // a tiny sentence ("Hi.") joins the line after it, or the one before at the end
    for (let i = 0; i < out.length && out.length > 1;) {
      const l = out[i], n = l.b - l.a + 1, next = out[i + 1], prev = out[i - 1];
      if (n >= LINE_MIN) { i++; continue; }
      if (next && next.b - l.a + 1 <= LINE_MAX) { next.a = l.a; out.splice(i, 1); } else if (prev && l.b - prev.a + 1 <= LINE_MAX) { prev.b = l.b; out.splice(i, 1); } else i++;
    }
    return out;
  }
  // the steps inside a line: 'words' (the ones that carry a vowel worth shaping), 'pairs' (two by two), 'all'
  function parts(texts, ln, rung) {
    if (rung === 'all' || ln.b === ln.a) return [{ a: ln.a, b: ln.b }];
    const out = [];
    if (rung === 'words') {
      for (let i = ln.a; i <= ln.b; i++) if (!D.isFnWord(bare(texts[i]))) out.push({ a: i, b: i });
      return out.length ? out : [{ a: ln.a, b: ln.b }];
    }
    for (let i = ln.a; i < ln.b; i += 2) out.push({ a: i, b: i + 1 });
    if ((ln.b - ln.a) % 2 === 0) out.push({ a: ln.b - 1, b: ln.b }); // an odd word out pairs up with the one before it
    return out;
  }

  // ---- was it on the goal? ----
  // Half the words or more, and the middle one. Speech is meant to rise and fall: a natural reading centred on the goal passes
  // nine lines in ten this way, but only half of them if 70% of the words had to be inside, which would teach a monotone
  const SHARE = { p: 0.5, r: 0.5 };
  const LOOSE_ST = 0.5; // semitones past the edge of the pitch band that still count
  const st = (k) => Math.pow(2, k / 12);
  // one word: { p, r } each 0 on the goal, -1 below it, 1 above it, or null when it couldn't be read
  function side(w, g) {
    const p = w && w.p > 0 ? (w.p < g.pitch[0] / st(LOOSE_ST) ? -1 : w.p > g.pitch[1] * st(LOOSE_ST) ? 1 : 0) : null, r0 = w && w.r != null ? Math.round(w.r) : null;
    const r = r0 == null ? null : g.goal === 'masc' ? (r0 > g.res[1] ? 1 : 0) : r0 < g.res[0] ? -1 : 0;
    return { p, r };
  }
  // ws: [{ p, r }] for the words tried; g: { goal, pitch: [lo, hi], res: [lo, hi] }; count: 'pitch' | 'res' | 'both'
  // -> { ok, unread (what counts couldn't be measured, so it's neither), p, r: { ok (null: couldn't be read), val, side }, words: [{ p, r }] }
  function judge(ws, g, count) {
    const words = ws.map(w => side(w, g));
    const one = (k) => {
      const v = ws.map(w => w && w[k]).filter(x => x != null && (k === 'r' || x > 0)); // one readable word can't speak for a whole line
      if (v.length < (ws.length <= 3 ? 1 : k === 'p' ? Math.ceil(ws.length / 3) : 2)) return { ok: null, val: null, side: null };
      const val = D.median(v), s = side({ [k]: val }, g)[k], on = words.filter(w => w[k] === 0).length / v.length;
      const most = words.filter(w => w[k] < 0).length >= words.filter(w => w[k] > 0).length ? -1 : 1;
      return { ok: s === 0 && on >= SHARE[k], val, side: s || (on >= SHARE[k] ? 0 : most) };
    };
    const p = one('p'), r = one('r');
    // one or two words often have no vowel long enough to read; then pitch alone decides, and the reader says so
    const ok = count === 'pitch' ? p.ok === true : count === 'res' ? r.ok === true : p.ok === true && (r.ok === true || (r.ok === null && ws.length <= 2));
    const unread = !ok && ((count !== 'res' && p.ok == null) || (count !== 'pitch' && r.ok == null)) && !(count === 'both' && (p.ok === false || r.ok === false));
    return { ok, unread, p, r, words };
  }
  const list = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1));
  // what to tell the person about a try, in a sentence or two
  function say(j, texts, g, count) {
    const out = [], fem = g.goal !== 'masc', quote = (k, d) => j.words.map((w, i) => (w[k] === d ? `“${bare(texts[i])}”` : null)).filter(Boolean);
    const q = (k, word, d) => { const x = quote(k, d); return texts.length < 3 || !x.length ? '' : ` ${list(x.slice(0, 4))} ${x.length > 1 ? 'were' : 'was'} ${word}.`; };
    if (count !== 'res') {
      if (j.p.ok == null) out.push("Too little voice to read a pitch. Try it a little louder.");
      else out.push(`Pitch ${Math.round(j.p.val)} Hz${j.p.ok ? (j.ok ? '.' : ', on your goal.') : `${side({ p: j.p.val }, g).p === 0 ? ` in the middle, but too few words were inside ${g.pitch[0]} to ${g.pitch[1]}.` : `; your goal is ${g.pitch[0]} to ${g.pitch[1]}.`}` + q('p', j.p.side < 0 ? 'low' : 'high', j.p.side)}`);
    }
    if (count !== 'pitch') {
      if (j.r.ok == null) out.push(texts.length <= 2 ? "No vowel lasted long enough to read resonance here. It'll show in the whole line." : 'No vowel held still long enough to read resonance. Say it a little slower.');
      else out.push(`Resonance ${Math.round(j.r.val)}${j.r.ok ? (j.ok ? '.' : ', on your goal.') : `${side({ r: j.r.val }, g).r === 0 ? ' in the middle, but too few words got there.' : `; your goal is ${fem ? g.res[0] + ' or more' : g.res[1] + ' or less'}.`}` + q('r', fem ? 'dark' : 'bright', fem ? -1 : 1)}`);
    }
    return out.join(' ');
  }

  // ---- what is green ----
  // marks: { [line key]: { p, r, b: 1 } }, by the line's own words, so an edited text only forgets the lines that changed
  const key = (texts, ln) => D.textHash(texts.slice(ln.a, ln.b + 1).map(t => bare(t).toLowerCase()).join(' '));
  const FIELD = { pitch: 'p', res: 'r', both: 'b' };
  function mark(marks, k, j) {
    const m = Object.assign({}, marks[k]);
    for (const [f, v] of [['p', j.p.ok], ['r', j.r.ok], ['b', j.p.ok == null || j.r.ok == null ? null : j.p.ok && j.r.ok]]) if (v != null) m[f] = v ? 1 : 0;
    return Object.assign({}, marks, { [k]: m });
  }
  const green = (marks, k, count) => !!(marks[k] && marks[k][FIELD[count]]);
  // a whole reading marks every line it has numbers for
  function fromReading(marks, texts, ws, g) { return lines(texts).reduce((m, ln) => mark(m, key(texts, ln), judge(ws.slice(ln.a, ln.b + 1), g, 'both')), marks); }

  const api = { lines, parts, judge, say, key, mark, green, fromReading, side };
  if (node) module.exports = api; else root.VTLadder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
