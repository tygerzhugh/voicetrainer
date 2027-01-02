// "Compare and practise" in the session report: both clips on one graph, word-by-word graphs, new tries, and a chat with
// Claude about them. The numbers and the prompt come from clipcoach.js, the word graphs from src/passage-ui.js.
(function () {
  'use strict';
  const K = window.VCLIP, S = window.VSSES, D = window.VTDSP, P = window.VTPassage, FS = 24000, MAX_TRY_S = 12;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b; };
  const NAME = { best: 'MVP clip', weak: 'Place to improve' }, COL = { best: '#9aa6ff', weak: '#ffb066', take: '#ffffff' };
  const LANE = { f0: { n: 'Pitch', u: ' Hz', z: S.BAND, lo: 150, hi: 290 }, res: { n: 'Resonance', u: '', z: S.RES_ZONE, lo: 20, hi: 90 }, breath: { n: 'Breathiness', u: '', lo: 0, hi: 100 } };
  const GOALS = { goal: 'fem', pitch: S.BAND, res: S.RES_ZONE, breath: [36, 65] };
  const seen = new WeakMap(); // measurements by clip sound, so picking another and back is instant
  const floats = (pcm) => D.fromPcm16(pcm), measured = (pcm) => { if (!seen.has(pcm)) seen.set(pcm, K.measure(floats(pcm), FS)); return seen.get(pcm); };
  let live = null;

  // x: { best, weak (clips or undefined), rec, tip: { low, high, dark }, pron, save(), sample() -> the page's link to Claude or null,
  //   play(pcm, { from, to, at(seconds), end(natural) }), stop(), openMic() -> Promise<stream> }
  function mount(host, x) {
    close(); host.replaceChildren(); host.hidden = true;
    const clips = { best: x.best, weak: x.weak }, m = {};
    for (const k of ['best', 'weak']) if (clips[k]) m[k] = measured(clips[k].clip.pcm);
    const have = ['best', 'weak'].filter((k) => m[k]); if (!have.length) return;
    host.hidden = false;
    const me = live = { dead: false, take: null, ask: null }, focus = x.rec.focus === 'off' ? 'both' : x.rec.focus;
    const id = have.map((k) => k[0] + clips[k].clip.id).join('-'), chats = x.rec.chats || (x.rec.chats = {});
    const pcmOf = { best: clips.best && clips.best.clip.pcm, weak: clips.weak && clips.weak.clip.pcm };
    let lane = 'f0', tries = [], of = m.weak ? 'weak' : 'best', shown = -1, head = null, busy = '', note = '', talkNote = '', turns = chats[id] || [], playing = '';

    // ---- both clips on one graph ----
    const two = have.length === 2, title = el('h2', '', two ? 'Compare the two' : `Work on your ${NAME[have[0]]}`), said = el('p', '', two ? K.verdict(m.best, m.weak) : 'Keep both clips next time to compare them.');
    const tabs = el('div', 'row'), plot = el('canvas', 'cx-plot'), key = el('div', 'row cx-key'), table = el('table', 'cx-table');
    plot.setAttribute('role', 'img');
    const series = () => have.map((k) => ({ k, m: m[k], name: NAME[k] })).concat(shown >= 0 ? [{ k: 'take', m: tries[shown].m, name: `Try ${shown + 1}` }] : []);
    const first = (q) => (q.pts.find((p) => p.f0 != null) || { t: 0 }).t;
    function draw() {
      const w = plot.clientWidth, h = plot.clientHeight, r = devicePixelRatio || 1; if (me.dead || w < 60) return;
      plot.width = w * r; plot.height = h * r; const g = plot.getContext('2d'), l = LANE[lane], all = series(), vals = all.flatMap((s) => s.m.pts.map((p) => p[lane]).filter((v) => v != null));
      const lo = Math.min(l.lo, ...vals) - 3, hi = Math.max(l.hi, ...vals) + 3, span = Math.max(1, ...all.map((s) => s.m.dur - first(s.m))), L = 36, X = (t) => L + t / span * (w - L - 8), Y = (v) => h - 24 - (v - lo) / (hi - lo) * (h - 34);
      g.scale(r, r); g.font = '13px "Instrument Sans",sans-serif'; g.fillStyle = '#16131b'; g.fillRect(0, 0, w, h);
      if (l.z) { g.fillStyle = '#143c37'; g.fillRect(L, Y(l.z[1]), w - L - 8, Y(l.z[0]) - Y(l.z[1])); g.fillStyle = '#b3aabd'; g.textAlign = 'right'; for (const v of l.z) g.fillText(v, L - 6, Y(v) + 4); }
      g.fillStyle = '#b3aabd'; g.textAlign = 'left'; g.fillText('start', L, h - 6); g.textAlign = 'right'; g.fillText(span.toFixed(1) + ' sec', w - 8, h - 6);
      g.lineWidth = 3; g.lineJoin = g.lineCap = 'round';
      for (const s of all) { const t0 = first(s.m); g.strokeStyle = COL[s.k]; g.setLineDash(s.k === 'weak' ? [7, 6] : []); g.beginPath(); let last = null;
        for (const p of s.m.pts) { const v = p[lane]; if (v == null) { last = null; continue; } const q = [X(p.t - t0), Y(v)]; if (last) g.lineTo(...q); else g.moveTo(...q); last = q; } g.stroke(); }
      g.setLineDash([]); if (head) { const s = all.find((z) => z.k === head.k); if (s) { const px = X(Math.max(0, head.t - first(s.m))); g.strokeStyle = COL[head.k]; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, 4); g.lineTo(px, h - 24); g.stroke(); } }
      plot.setAttribute('aria-label', `${l.n} through each clip. ` + all.map((s) => `${s.name}: ${s.m[lane] == null ? 'not read' : Math.round(s.m[lane]) + l.u}`).join('. '));
    }
    function paint() {
      tabs.replaceChildren(...Object.keys(LANE).map((k) => { const b = button('', LANE[k].n, () => { lane = k; paint(); tabs.children[Object.keys(LANE).indexOf(k)].focus({ preventScroll: true }); }); b.setAttribute('aria-pressed', String(k === lane)); return b; }));
      const all = series(); key.replaceChildren(...all.map((s) => { const c = el('span', 'sm'), i = el('i'); i.style.borderTop = `3px ${s.k === 'weak' ? 'dashed' : 'solid'} ${COL[s.k]}`; c.append(i, s.name); return c; }), ...(LANE[lane].z ? [(() => { const c = el('span', 'sm'), i = el('i', 'zone'); c.append(i, 'goal zone'); return c; })()] : []));
      const row = (cells, tag = 'td') => { const r = el('tr'); cells.forEach((c, i) => r.append(el(i ? tag : 'th', '', c))); return r; }, n = (v, u) => (v == null ? 'not read' : Math.round(v) + u);
      table.replaceChildren(row([''].concat(all.map((s) => s.name)), 'th'), ...Object.entries(LANE).map(([k, l]) => row([l.n].concat(all.map((s) => n(s.m[k], l.u))))), row(['Time in your pitch band'].concat(all.map((s) => Math.round(s.m.inb * 100) + '%'))));
      draw();
    }
    // one sound at a time; k names the line its playhead belongs to
    function play(pcm, k, name, end) { x.play(pcm, { at: (t) => { head = { k, t }; draw(); }, end: (natural) => { head = null; playing = ''; if (!me.dead) { draw(); buttons(); } if (end) end(natural); } }); playing = name; buttons(); }
    const both = button('', 'Play one after the other', () => { if (playing === 'both') return halt(); halt(); play(pcmOf.weak, 'weak', 'both', (natural) => { if (natural && !me.dead) play(pcmOf.best, 'best', 'both'); }); });
    const halt = () => x.stop();
    function buttons() { both.textContent = playing === 'both' ? 'Stop' : 'Play one after the other'; paintTries(); }

    // ---- the words ----
    const words = el('div', 'cx-words');
    function paintWords(say) {
      if (me.dead) return; words.replaceChildren(el('h3', '', 'Word by word'));
      const miss = have.filter((k) => !clips[k].clip.words);
      if (miss.length) {
        words.append(el('p', 'sm', say || 'See the pitch and resonance of each word you said, and play or coach just a part.'));
        if (!say || /\.$/.test(say)) words.append(button('', 'Show the words', () => getWords()));
        return;
      }
      words.append(el('p', 'sm', 'Tap a word, then another to pick everything between them. The words are an automatic guess, so some will be wrong.'));
      for (const k of have) {
        const w = clips[k].clip.words, box = el('div', 'cx-clipwords'), h = el('div'); box.append(el('h4', '', NAME[k]), h); words.append(box);
        if (!w.byWord.length) { h.append(el('p', 'sm', 'No words could be made out in this clip.')); continue; }
        const pg = window.VTPassageUI.mount(h, { rec: w, spots: [], ref: null, about: '', goals: GOALS, bare: true, ask: (a, b, q) => send(`Coach me on just this part of the ${k === 'best' ? 'MVP clip' : 'place to improve'}: "${q}" (${a === b ? `word ${a + 1}` : `words ${a + 1} to ${b + 1}`}).`) });
        pg.audio({ play: (a, b, cb) => { halt(); playing = ''; x.play(pcmOf[k], { from: Math.max(0, w.ws[a] - 0.03), to: w.we[b] + 0.08, at: (t) => { let i = a; while (i < b && w.ws[i + 1] <= t) i++; cb.word(i); head = { k, t }; draw(); }, end: (natural) => { head = null; if (me.dead) return; draw(); if (natural) cb.end(); else cb.taken(); } }); }, stop: halt });
      }
    }
    async function getWords(yes) {
      const st = await window.VTAsr.state(); if (me.dead) return;
      if (st.state === 'none') return paintWords('This copy of the app has no speech model beside it, so it can\'t work out the words.');
      if (st.state === 'get' && !yes) { paintWords(`This needs a speech model first: a ${st.mb} MB download, once. Your voice stays on this computer.`); words.lastChild.replaceWith(el('div', 'row')); words.lastChild.append(button('pri', 'Download and show the words', () => getWords(true)), button('', 'Not now', () => paintWords())); return; }
      try {
        for (const k of have) {
          const c = clips[k].clip; if (c.words) continue;
          paintWords('Getting the speech model…'); const line = words.querySelector('.sm'), tell = (t) => { line.textContent = t; };
          const f = floats(c.pcm), w = await window.VTAsr.transcribe(new Float32Array(D.resample(f, FS, 16000)), (v) => tell(v == null ? 'Starting the speech model…' : `Getting the speech model… ${Math.round(v * 100)}%`), () => tell('Writing down the words…'));
          c.words = K.measureWords(f, FS, w, x.pron);
        }
        x.save(); paintWords();
      } catch (e) { paintWords(e.message === 'download' || e instanceof TypeError ? 'The speech model didn\'t finish downloading. Check your connection and try again. It picks up where it stopped.' : 'The speech model couldn\'t run here. Close other heavy apps and try again.'); }
    }

    // ---- saying it again ----
    const prac = el('div', 'cx-prac');
    function paintTries() {
      if (me.dead) return; const k = K.kind(m[of], focus), pick = el('div', 'row'), go = el('div', 'row'), list = el('ol', 'cx-tries');
      if (two) for (const t of ['weak', 'best']) { const b = button('', NAME[t], () => { if (me.take) return; of = t; tries = []; shown = -1; paint(); paintTries(); }); b.setAttribute('aria-pressed', String(t === of)); pick.append(b); }
      const rec = me.take, hear = button('', playing === 'of' ? 'Stop' : 'Hear it first', () => { if (playing === 'of') return halt(); halt(); play(pcmOf[of], of, 'of'); });
      hear.disabled = !!rec; go.append(hear, button(rec ? 'stop' : 'pri', rec ? 'Stop' : tries.length ? 'Try again' : 'Record a try', rec ? () => endTake() : startTake));
      const order = tries.map((t, i) => [K.judge(t.m, m[of], focus).off, i]).sort((a, b) => a[0] - b[0]), top = tries.length > 1 && order[1][0] - order[0][0] > 0.05 ? order[0][1] : -1;
      tries.forEach((t, i) => {
        const j = K.judge(t.m, m[of], focus), li = el('li'), b = button('', playing === 'try' + i ? 'Stop' : 'Play', () => { if (playing === 'try' + i) return halt(); halt(); shown = i; paint(); play(t.pcm, 'take', 'try' + i); });
        b.setAttribute('aria-label', `${b.textContent} try ${i + 1}`);
        const txt = el('div'); txt.append(el('b', j.closer || j.on ? 'up' : '', (j.on ? 'On your goal' : j.closer ? 'Closer to your goal' : j.closer === false ? 'Further from your goal' : 'Too close to call') + (i === top ? ', your closest yet' : '')),
          el('span', 'sm', [`${Math.round(t.m.f0)} Hz (${j.f0})`, t.m.res == null ? 'resonance not read' : `resonance ${Math.round(t.m.res)}${j.res ? ` (${j.res})` : ''}`].join(', ')));
        li.append(txt, b); list.prepend(li); li.value = i + 1;
      });
      const how = el('p', '', k ? x.tip[k] : 'This one is already on your goal. Say it again to make it a habit.');
      const status = el('p', 'sm', note || (rec ? 'Listening. Say the same line, then press Stop.' : tries.length ? 'Tries are only kept until you leave this report.' : 'Say the same line again and see if it moves towards your goal.')); status.setAttribute('role', 'status');
      prac.replaceChildren(el('h3', '', 'Say it again'), ...(two ? [pick] : []), how, go, status, list);
    }
    async function startTake() {
      if (me.take) return; halt(); note = 'Starting the microphone…'; const t = me.take = { bits: [], n: 0 }; paintTries();
      try {
        t.stream = await x.openMic(); t.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (t.ctx.state === 'suspended') await t.ctx.resume();
        if (me.dead || me.take !== t) return free(t);
        t.src = t.ctx.createMediaStreamSource(t.stream); t.proc = t.ctx.createScriptProcessor(2048, 1, 1);
        t.proc.onaudioprocess = (e) => { if (!t.n) { note = ''; paintTries(); } t.bits.push(e.inputBuffer.getChannelData(0).slice()); t.n += 2048; if (t.n > MAX_TRY_S * t.ctx.sampleRate) endTake(); };
        t.src.connect(t.proc); t.proc.connect(t.ctx.destination);
      } catch (e) { free(t); me.take = null; note = 'The microphone could not be used. Allow it, then try again.'; if (!me.dead) paintTries(); }
    }
    function free(t) { if (t.proc) { t.proc.onaudioprocess = null; t.proc.disconnect(); } if (t.stream) t.stream.getTracks().forEach((q) => q.stop()); if (t.ctx) t.ctx.close().catch(() => {}); }
    me.free = () => { if (me.take) free(me.take); me.take = null; };
    function endTake() {
      const t = me.take; if (!t) return; me.take = null; const sr = t.ctx ? t.ctx.sampleRate : FS, all = new Float32Array(t.n); let at = 0; for (const b of t.bits) { all.set(b, at); at += b.length; } free(t);
      const pcm = D.toPcm16(D.resample(all, sr, FS)), q = t.n ? measured(pcm) : null;
      if (!q) note = 'There wasn\'t enough voice in that one. Try again, a bit closer to the microphone.';
      else { note = q.clip ? 'That one was too loud for the microphone, so its numbers are rough.' : ''; tries.push({ m: q, pcm, of }); shown = tries.length - 1; paint(); }
      paintTries();
    }

    // ---- the coach ----
    const talk = el('div', 'cx-talk'), log = el('div', 'cx-log'), status = el('p', 'sm'), foot = el('div', 'cx-foot'); log.setAttribute('role', 'log'); status.setAttribute('role', 'status');
    talk.append(el('h3', '', 'Your coach'), log, status, foot); let draft = '';
    const ctx = () => ({ best: m.best && { m: m.best, rec: clips.best.clip.words }, weak: m.weak && { m: m.weak, rec: clips.weak.clip.words }, tries, focus });
    const bubble = (t) => { const b = el('p', 'cx-msg ' + (t.role === 'user' ? 'me' : 'coach'), t.text); return b; };
    function paintTalk() {
      if (me.dead) return; log.replaceChildren(...turns.map(bubble)); log.hidden = !turns.length; foot.replaceChildren();
      const ready = x.sample(); status.textContent = talkNote || (turns.length ? '' : ready ? 'Claude gets the numbers, and the words if you showed them. Never your voice.' : 'Claude can\'t be reached from here. You can copy the numbers into a chat instead.');
      if (!ready) return foot.append(button('', 'Copy for Claude', () => navigator.clipboard.writeText(K.messages(ctx(), [{ role: 'user', text: 'Compare these clips and coach me.' }])[0].content).then(() => { talkNote = 'Copied.'; paintTalk(); }, () => { talkNote = 'Copying was blocked.'; paintTalk(); })));
      if (busy) return foot.append(button('', 'Stop', () => { if (me.ask) me.ask.abort(); }));
      if (turns.length && turns[turns.length - 1].role === 'user') return foot.append(button('pri', 'Ask again', () => send()));
      const q = el('div', 'row'), asks = [].concat(two ? [['Compare the two', 'Compare these two clips. What did I do in the MVP that I can bring to the other one?']] : [], m.weak ? [['Coach the place to improve', 'Coach me on the place to improve.']] : [], m.best ? [['What worked in the MVP', 'What worked in my MVP clip, and how do I do it again on purpose?']] : [], tries.length ? [['How were my tries?', 'How did my new tries go, and what should I change on the next one?']] : []);
      asks.forEach(([n, t], i) => q.append(button(!turns.length && !i ? 'pri' : '', n, () => send(t))));
      const form = el('form', 'cx-form'), input = el('input'), go = el('button', '', 'Send'); input.id = 'cx-ask'; input.maxLength = 1000; input.value = draft; input.placeholder = 'Ask, or say how it felt'; input.setAttribute('aria-label', 'Message your coach'); input.oninput = () => { draft = input.value; };
      form.onsubmit = (e) => { e.preventDefault(); const t = input.value.trim(); if (t) { draft = ''; send(t); } }; form.append(input, go); foot.append(q, form);
    }
    async function send(t) {
      if (busy) { talk.scrollIntoView({ block: 'nearest' }); return; } const sample = x.sample(); if (!sample) { talkNote = ''; paintTalk(); talk.scrollIntoView({ block: 'nearest' }); return; }
      if (t) turns = (turns.length && turns[turns.length - 1].role === 'user' ? turns.slice(0, -1) : turns).concat({ role: 'user', text: t });
      busy = '1'; talkNote = 'Your coach is looking at your clips…'; const ac = me.ask = new AbortController(); paintTalk(); talk.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const wip = bubble({ role: 'assistant', text: '' });
      try {
        const a = await sample(K.messages(ctx(), turns), { cache: false, signal: ac.signal, onText: (o) => { if (me.dead) return; if (!wip.isConnected) log.append(wip); wip.textContent = o.text; } });
        talkNote = a.text ? (a.truncated ? 'That answer was cut short.' : '') : 'Claude sent an empty answer. Ask again.'; if (a.text) turns = turns.concat({ role: 'assistant', text: a.text });
        if (a.text) { chats[id] = turns; x.save(); }
      } catch (e) { const c = e && e.code; talkNote = ac.signal.aborted ? 'Stopped.' : c === 'not_granted' ? 'Claude isn\'t allowed on this page. Reload it to be asked again.' : c === 'rate_limited' ? 'Claude is busy or you\'ve reached a usage limit. Wait a few minutes, then ask again.' : 'Claude couldn\'t answer just now. Ask again in a moment.'; }
      busy = ''; me.ask = null; paintTalk();
    }

    host.append(title, said, ...(two ? [both] : []), tabs, plot, key, table, prac, words, talk);
    me.refresh = paintTalk; me.ro = new ResizeObserver(draw); me.ro.observe(plot); paint(); paintTries(); paintWords(); paintTalk();
  }
  function close() { const l = live; live = null; if (!l) return; l.dead = true; if (l.free) l.free(); if (l.ask) l.ask.abort(); if (l.ro) l.ro.disconnect(); }
  window.VCUI = { mount, measured, close, refresh() { if (live && live.refresh) live.refresh(); } };
})();
