// "Your recordings": pick a file, get it as a transcript with marks where the voice changed, tap a line to hear it and see
// every word's numbers. Recordings, words and numbers stay in this browser. The numbers come from recording.js, the words
// from asr.js; app.js hands in decoding, measuring and playing.
(function () {
  const R = window.VTRecording, P = window.VTPassage, Asr = window.VTAsr, T = window.VTTranscribe, store = window.VTClipStore('voicetrainer-recordings');
  const KEEP = 10, MAX_BYTES = 300e6;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b; };
  let box = null, h = null, list = [], say = '', busy = false, waiting = null, openId = null;

  // hooks: { decode(file, tell) -> { x, fs }, resample(x, from, to), wav(x, fs), measure(x, fs, words, tell(share)) -> { rec, tl }, goals(),
  //   coach(host, rec, more), player(item) -> Promise<ctl | null>, keep(item, a, b, quote, stats), opened(), forget(id), about }
  async function init(host, hooks) { box = host; h = hooks; render(); list = await store.all(); render(); }
  const tell = (t) => { say = t; const s = box.querySelector('.rc-say'); if (s) s.textContent = t; };
  const pct = (v) => `${Math.round(v * 100)}%`;

  async function pick(file) {
    if (!file || busy) return;
    if (file.size > MAX_BYTES) { say = 'That file is too big for the browser. Cut it into shorter pieces first.'; return render(); }
    const s = await Asr.state();
    if (s.state === 'none') { say = 'This copy of the page has no speech model beside it, so it can\'t make a transcript. Open it on claude.ai.'; return render(); }
    if (s.state === 'get') { waiting = { file, mb: s.mb }; say = ''; return render(); }
    make(file);
  }
  async function make(file) {
    waiting = null; busy = true; openId = null; say = 'Opening the recording…'; render();
    let step = 'open';
    try {
      const c = await h.decode(file, tell), n = Math.min(c.x.length, R.MAX_S * c.fs), cut = c.x.length > n, x = c.x.subarray(0, n);
      step = 'words'; tell('Getting the speech model…');
      const words = await Asr.transcribe(new Float32Array(h.resample(x, c.fs, T.FS)),
        (v) => tell(v == null ? 'Starting the speech model…' : `Getting the speech model… ${pct(v)}`), (v) => tell(`Writing down the words… ${pct(v)}`));
      if (!words.length) { say = 'No words were heard in that recording. It works with English speech, and best with one person close to the microphone.'; busy = false; return render(); }
      step = 'measure'; tell('Measuring your voice…');
      const id = 'v' + Date.now().toString(36), name = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Recording';
      const { rec, tl } = await h.measure(x, c.fs, words, (v) => tell(`Measuring your voice… ${pct(v)}`));
      const item = { id, at: new Date().toISOString(), name, secs: Math.round(n / c.fs), words, rec: Object.assign(rec, { id, title: name }), tl, blob: h.wav(x, c.fs) };
      const ok = await store.put(item);
      for (const old of (await store.all()).slice(0, -KEEP)) { await store.remove(old.id); h.forget(old.id); }
      list = await store.all(); openId = id;
      say = [cut ? `Only the first ${R.MAX_S / 60} minutes were used.` : '', ok ? '' : 'This browser wouldn\'t store it, so it lasts until you close the page.'].filter(Boolean).join(' ');
    } catch (e) {
      say = step === 'open' ? 'The sound in that file couldn\'t be opened. A screen recording needs sound in it; MP4, MOV, MP3, M4A and WAV usually work.'
        : step === 'words' ? (e.message === 'download' || e instanceof TypeError ? 'The speech model didn\'t finish downloading. Check your connection and try again; it picks up where it stopped.' : 'The speech model couldn\'t run here. It needs a lot of memory, so try a shorter recording, or a computer instead of a phone.')
          : 'Something went wrong while measuring that recording. Try a shorter one.';
    }
    busy = false; render(); if (openId) reveal();
  }
  const reveal = () => { const d = box.querySelector('.rc-open'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  function render() {
    if (!box) return;
    window.VTClipPlay.stop();
    const head = el('div', 'section-head'), t = el('h3', '', 'Your recordings'); t.insertAdjacentHTML('beforeend', h.about);
    const file = el('input'); file.type = 'file'; file.accept = 'audio/*,video/*'; file.hidden = true; file.addEventListener('change', () => { pick(file.files[0]); file.value = ''; });
    const plus = button('btn', 'Add a recording', () => file.click()); plus.disabled = busy;
    head.append(t, plus, file);
    const parts = [head];
    if (!list.length && !waiting && !busy) parts.push(el('p', 'small muted', 'Add a recording of yourself talking, up to 10 minutes, and read it back as a transcript that marks where your pitch, resonance or tone changed. Everything stays in this browser.'));
    const status = el('p', 'small rc-say', say); status.setAttribute('role', 'status'); parts.push(status);
    if (waiting) {
      const w = el('div', 'rc-get'), row = el('div', 'btn-row');
      w.append(el('p', '', `The first transcript needs a speech model: a ${waiting.mb} MB download, once. After that it stays in this browser, and your recordings are never uploaded.`));
      row.append(button('btn primary', 'Download and continue', () => make(waiting.file)), button('btn ghost', 'Cancel', () => { waiting = null; render(); })); w.append(row); parts.push(w);
    }
    if (list.length) {
      const ul = el('ul', 'fs-list');
      for (const v of list.slice().reverse()) { ul.append(item(v)); }
      parts.push(ul);
    }
    box.replaceChildren(...parts);
  }
  function item(v) {
    const on = v.id === openId, li = el('li', 'fs-item rc-item' + (on ? ' on rc-open' : '')), text = el('div', 'fs-text'), name = el('input', 'gv-name');
    name.value = v.name; name.maxLength = 60; name.id = 'rc-' + v.id; name.setAttribute('aria-label', 'Name of this recording');
    name.addEventListener('change', () => { v.name = v.rec.title = name.value.trim() || v.name; name.value = v.name; store.put(v); });
    text.append(name, el('span', 'small muted', [new Date(v.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), R.clock(v.secs), `${v.words.length} words`].join(' · ')));
    const btns = el('div', 'fs-btns'), del = button('btn sm ghost', 'Delete', async () => {
      if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Tap again'; return; }
      await store.remove(v.id); h.forget(v.id); list = await store.all(); if (on) openId = null; render();
    });
    const tog = button('btn sm' + (on ? '' : ' primary'), on ? 'Close' : 'Open', () => { openId = on ? null : v.id; say = ''; render(); if (openId) reveal(); }); tog.setAttribute('aria-expanded', String(on));
    btns.append(tog, del); li.append(text, btns);
    if (on) { h.opened(); li.append(view(v)); }
    return li;
  }

  // ---- one recording, open ----
  function view(v) {
    const w = el('div', 'rc-view'), goals = h.goals(), rows = P.rowsOf(v.rec), lanes = P.lanes(goals), ls = R.lines(v.words), lv = R.levels(rows, ls, lanes), ch = R.changes(lv, lanes);
    const sum = el('p', 'rc-sum'), r = v.rec, bits = [];
    if (r.pitchMedian != null) bits.push(`pitch ${r.pitchMedian} Hz (${r.pitchP10}-${r.pitchP90})`);
    if (r.resonance != null) bits.push(`resonance ${r.resShaky ? '≈' : ''}${Math.round(r.resonance)}`);
    if (r.breath != null) bits.push(`breathiness ${Math.round(r.breath)}`);
    sum.textContent = 'Overall: ' + (bits.join(' · ') || 'too little voice to measure') + '.';
    const on = lanes.filter(l => l.key === 'pitch' || l.key === 'res').map(l => [l, R.share(lv, l)]).filter(([, s]) => s).map(([l, s]) => `${l.name.toLowerCase()} was on your goal in ${s.on} of ${s.of} lines`);
    const found = el('p', 'small muted', [`${ch.length || 'No'} ${ch.length === 1 ? 'change' : 'changes'} marked`].concat(on).join('; ') + '. A line needs a few measured words to count.');
    const coachBox = el('div'), body = el('div', 'rc-lines'), key = el('p', 'small muted', 'Tap a line to hear it and see each word\'s numbers; tap a word there to pick just that part. Dotted words may have been misheard.');
    const coach = h.coach(coachBox, v.rec, R.forCoach(rows, v.words, ls, lv, ch));
    let ctl = null, shown = null;
    const ready = h.player(v).then(c => { ctl = c; });

    // the line's own word-by-word graphs, with their play, loop, keep and ask buttons
    async function expand(i, li) {
      if (shown) { shown.host.remove(); shown.li.classList.remove('on'); shown.btn.setAttribute('aria-expanded', 'false'); if (ctl) ctl.stop(); const same = shown.li === li; shown = null; if (same) return; }
      const { a, b } = ls[i], host = el('div'), btn = li.querySelector('.rc-line');
      li.append(host); li.classList.add('on'); btn.setAttribute('aria-expanded', 'true');
      const mine = shown = { host, li, btn };
      const part = Object.assign({}, v.rec, { byWord: v.rec.byWord.slice(a, b + 1), bw: v.rec.bw.slice(a, b + 1) });
      const pg = window.VTPassageUI.mount(host, { rec: part, spots: [], ref: null, about: '', goals, bare: true,
        ask: (p, q, quote) => coach.part(a + p, a + q, quote), keep: (p, q, quote, stats) => h.keep(v, a + p, a + q, quote, stats) });
      await ready; if (shown !== mine) return;
      if (ctl) pg.audio({ play: (p, q, cb) => ctl.play(a + p, a + q, Object.assign({}, cb, { word: (k) => cb.word(k < 0 ? k : k - a) })), stop: () => ctl.stop() });
      pg.pick(0, b - a);
    }
    const ol = el('ol');
    ls.forEach(({ a, b }, i) => {
      const li = el('li'), here = ch.filter(c => c.line === i), btn = button('rc-line', '', () => expand(i, li));
      if (here.length) {
        const m = el('div', 'rc-marks');
        for (const c of here) { const k = el('span', 'rc-mark ' + (c.on ? 'on' : 'off')), a1 = el('b', '', c.up ? '↑ ' : '↓ '); a1.setAttribute('aria-hidden', 'true'); k.append(a1, R.say(c) + (c.key === 'breath' ? '' : c.on ? ' (on your goal)' : ' (off your goal)')); m.append(k); }
        li.append(m);
      }
      const words = el('span', 'rc-words'), nums = el('span', 'rc-nums'), x = lv[i];
      for (let k = a; k <= b; k++) words.append(el('span', v.words[k].sure < R.UNSURE ? 'unsure' : '', v.words[k].text), ' ');
      for (const l of lanes) if ((l.key === 'pitch' || l.key === 'res') && x[l.key] != null) nums.append(el('span', l.on(x[l.key]) ? 'on' : 'off', `${l.key === 'pitch' ? '' : 'res '}${x[l.key]}${l.unit}`));
      btn.setAttribute('aria-expanded', 'false'); btn.append(el('span', 'rc-t', R.clock(v.words[a].a)), words, nums); li.append(btn); ol.append(li);
    });
    body.append(ol); w.append(sum, found, coachBox, key, body);
    return w;
  }
  window.VTRecordingUI = { init, render, close() { if (openId) { openId = null; render(); } }, ids: () => list.map(v => v.id) };
})();
