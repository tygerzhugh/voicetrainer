// Goal voices: add a clip of a voice you like, see its numbers, and hold your readings up against it. Clips stay in this
// browser. The measuring is in goalvoice.js; app.js hands in how to decode a file and how to change the pitch goal.
(function () {
  const G = window.VTGoal, Play = window.VTClipPlay, store = window.VTClipStore('voicetrainer-goalvoices');
  const MAX = 8, MAX_BYTES = 150e6;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b; };
  let box = null, h = null, list = [], say = '', busy = false, draft = null;

  // The zone is every voice not taken out of it (v.out); it can be compared with like a voice, under the id ZONE
  const ZONE = 'zone', zone = () => G.zone(list.filter(v => !v.out).map(v => v.m));
  function picked() {
    if (h.chosen() !== ZONE) return list.find(v => v.id === h.chosen()) || null;
    const m = zone();
    return m && { id: ZONE, name: 'your zone', m };
  }
  // hooks: { decode(file, tell(text)) -> Promise<{ x, fs }> one channel, wav(x, fs) -> Blob, chosen() -> id, choose(id), changed(),
  //          band() the pitch goal now, setBand([lo, hi] | null), about (html for the info badge) }
  async function init(host, hooks) { box = host; h = hooks; render(); list = await store.all(); render(); if (picked()) h.changed(); }

  // A file first opens in a trimmer, so the voice can be picked out of a longer recording: draft = { name, x, fs, a, b } (seconds)
  async function open(file) {
    if (!file || busy) return;
    if (list.length >= MAX) { say = `You have ${MAX} goal voices, the most this browser holds. Delete one first.`; return render(); }
    if (file.size > MAX_BYTES) { say = 'That file is too big. Trim it on your phone to the part with the voice first.'; return render(); }
    busy = true; draft = null; say = 'Opening the clip…'; render();
    try {
      const c = await h.decode(file, tell), dur = c.x.length / c.fs;
      draft = { name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Goal voice', x: c.x, fs: c.fs, dur, a: 0, b: Math.min(dur, G.MAX_S) }; say = '';
    } catch (e) { say = 'The sound in that file couldn\'t be opened. A screen recording needs sound in it; MP4, MOV, MP3, M4A and WAV usually work.'; }
    busy = false; render();
  }
  const tell = (t) => { say = t; const s = box.querySelector('.gv-say'); if (s) s.textContent = t; };
  const part = () => draft.x.subarray(Math.floor(draft.a * draft.fs), Math.ceil(draft.b * draft.fs));
  async function measure() {
    const d = draft, x = part().slice(); busy = true; say = 'Measuring the voice…'; render();
    try {
      const it = G.measureSteps(x, d.fs);
      const m = await new Promise((done, fail) => {
        const step = () => {
          try {
            const t0 = performance.now(); let r;
            do r = it.next(); while (!r.done && performance.now() - t0 < 40);
            if (r.done) return done(r.value);
            tell(`Measuring the voice… ${Math.round(r.value * 100)}%`); setTimeout(step, 0);
          } catch (e) { fail(e); }
        };
        step();
      });
      if (!m.pitch) say = 'Not enough voice was heard in that part to measure. Try a part with one person talking and no music.';
      else {
        const v = { id: 'g' + Date.now().toString(36), at: new Date().toISOString(), name: d.name, m, secs: Math.round(x.length / d.fs), blob: h.wav(x, d.fs) };
        const ok = await store.put(v); list = await store.all();
        draft = null; h.choose(v.id); say = ok ? '' : 'This browser wouldn\'t store it, so it lasts until you close the page.';
      }
    } catch (e) { say = 'Something went wrong while measuring that part. Try a shorter one.'; }
    busy = false; render(); if (!draft) h.changed();
  }
  const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  function trimmer() {
    const d = draft, w = el('div', 'gv-trim'), wave = el('div', 'gv-wave'), N = 90, per = Math.max(1, Math.floor(d.x.length / N)), lv = [];
    for (let i = 0; i < N; i++) { let m = 0; for (let j = i * per, e = Math.min(d.x.length, j + per); j < e; j += 8) m = Math.max(m, Math.abs(d.x[j])); lv.push(m); }
    const top = Math.max(0.01, ...lv), bars = lv.map(v => { const b = el('i'); b.style.height = Math.max(4, v / top * 100).toFixed(0) + '%'; return b; });
    wave.append(...bars); wave.setAttribute('aria-hidden', 'true');
    const info = el('p', 'small'), MIN = Math.min(2, d.dur);
    const slide = (id, label, get, set) => {
      const l = el('label', 'gv-slide', label), r = el('input'); r.type = 'range'; r.id = id; r.min = 0; r.max = d.dur.toFixed(1); r.step = 0.1; r.value = get();
      r.addEventListener('input', () => { Play.stop(); set(+r.value); show(); }); l.append(r); return [l, r];
    };
    const [la, ra] = slide('gv-from', 'From', () => d.a, (v) => { d.a = Math.min(v, d.dur - MIN); d.b = Math.min(Math.max(d.b, d.a + MIN), d.a + G.MAX_S); });
    const [lb, rb] = slide('gv-to', 'To', () => d.b, (v) => { d.b = Math.max(v, MIN); d.a = Math.max(Math.min(d.a, d.b - MIN), d.b - G.MAX_S); });
    const show = () => {
      ra.value = d.a; rb.value = d.b; ra.setAttribute('aria-valuetext', clock(d.a)); rb.setAttribute('aria-valuetext', clock(d.b));
      info.textContent = `${clock(d.a)} to ${clock(d.b)} (${Math.round(d.b - d.a)} seconds${d.b - d.a >= G.MAX_S - 0.05 ? ', the most it can use' : ''})`;
      bars.forEach((b, i) => { const t = (i + 0.5) / N * d.dur; b.classList.toggle('in', t >= d.a && t <= d.b); });
    };
    show();
    const btns = el('div', 'pg-btns'), pl = button('btn sm', '▶ Play this part', () => Play.toggle(pl, h.wav(part(), d.fs)));
    btns.append(button('btn sm primary', 'Use this part', () => { Play.stop(); measure(); }), pl, button('btn sm ghost', 'Cancel', () => { draft = null; say = ''; render(); }));
    w.append(el('b', '', 'Pick the part where they\'re talking'), wave, la, lb, info, btns);
    return w;
  }
  const same = (a, b) => !!(a && b && a[0] === b[0] && a[1] === b[1]);

  function render() {
    if (!box) return;
    Play.stop();
    const head = el('div', 'section-head'), t = el('h3', '', 'Goal voices'); t.insertAdjacentHTML('beforeend', h.about);
    const file = el('input'); file.type = 'file'; file.accept = 'audio/*,video/*'; file.hidden = true; file.addEventListener('change', () => { open(file.files[0]); file.value = ''; });
    const plus = button('btn', 'Add a clip', () => file.click()); plus.disabled = busy;
    head.append(t, plus, file);
    const parts = [head];
    if (!list.length && !draft) parts.push(el('p', 'small muted', 'Add a clip of a voice you like, and your readings are shown next to it. A screen recording works: you pick the part to use. One person talking, without music, is best. Clips stay in this browser.'));
    const status = el('p', 'small gv-say', say); status.setAttribute('role', 'status'); parts.push(status);
    if (draft && !busy) parts.push(trimmer());
    const ul = el('ul', 'fs-list'), on = h.chosen();
    for (const v of list) ul.append(item(v, v.id === on));
    if (list.length) parts.push(ul);
    if (list.length > 1) parts.push(zoneCard());
    box.replaceChildren(...parts);
  }
  function item(v, on) {
    const li = el('li', 'fs-item gv-item' + (on ? ' on' : '')), text = el('div', 'fs-text'), m = v.m;
    const name = el('input', 'gv-name'); name.value = v.name; name.maxLength = 60; name.id = 'gv-' + v.id; name.setAttribute('aria-label', 'Name of this voice');
    name.addEventListener('change', () => { v.name = name.value.trim() || v.name; name.value = v.name; store.put(v); if (on) h.changed(); });
    const nums = [`${m.pitch.mid} Hz (${m.pitch.p10}-${m.pitch.p90})`, m.res != null ? `resonance ${m.shaky ? '≈' : ''}${Math.round(m.res)}` : '', m.breath != null ? `breathiness ${Math.round(m.breath)}` : '', `${v.secs} s`].filter(Boolean).join(' · ');
    text.append(name, el('span', 'small muted', nums), ...G.doubts(m).map(d => el('span', 'small gv-doubt', d)));
    const btns = el('div', 'fs-btns'), pl = button('btn sm', '▶ Play', () => Play.toggle(pl, v.blob));
    const use = button('btn sm' + (on ? ' primary' : ''), on ? '✓ Comparing' : 'Compare', () => { h.choose(on ? null : v.id); render(); h.changed(); }); use.setAttribute('aria-pressed', String(on));
    const del = button('btn sm ghost', 'Delete', async () => {
      if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Tap again'; return; }
      Play.stop(); await store.remove(v.id); list = await store.all(); const had = on || h.chosen() === ZONE; if (on || !picked()) h.choose(null); say = ''; render(); if (had) h.changed();
    });
    btns.append(pl, use, del);
    li.append(text, btns);
    if (list.length > 1) {
      const lab = el('label', 'gv-in small'), tick = el('input'); tick.type = 'checkbox'; tick.checked = !v.out; tick.id = 'gvz-' + v.id;
      tick.addEventListener('change', () => { v.out = !tick.checked; store.put(v); const was = h.chosen() === ZONE; if (was && !picked()) h.choose(null); render(); const t = document.getElementById(tick.id); if (t) t.focus(); if (was) h.changed(); });
      lab.append(tick, 'Count it in my zone'); li.append(lab);
    }
    if (on) li.append(bandRow(m, 'this voice'));
    return li;
  }
  function bandRow(m, who) {
    const goal = G.pitchGoal(m), now = h.band(), set = same(goal, now), row = el('div', 'gv-band');
    row.append(el('span', 'small muted', set ? `Your pitch goal is ${who}'s usual range, ${goal[0]}-${goal[1]} Hz.` : `${who[0].toUpperCase() + who.slice(1)} mostly sits at ${goal[0]}-${goal[1]} Hz. Your pitch goal is ${now[0]}-${now[1]} Hz.`));
    row.append(button('btn sm ghost', set ? 'Undo' : 'Make it my pitch goal', () => { h.setBand(set ? null : goal); render(); }));
    return row;
  }
  // What the voices have in common, from lowest to highest of each trait
  function zoneCard() {
    const z = zone(), on = !!z && h.chosen() === ZONE, card = el('div', 'gv-zone' + (on ? ' on' : '')), head = el('div', 'section-head');
    head.append(el('h4', '', z ? `Your zone, from ${z.voices} voices` : 'Your zone'));
    card.append(head);
    if (!z) { card.append(el('p', 'small muted', 'Count at least two voices in to see the zone they share.')); return card; }
    const use = button('btn sm' + (on ? ' primary' : ''), on ? '✓ Comparing' : 'Compare', () => { h.choose(on ? null : ZONE); render(); h.changed(); });
    use.setAttribute('aria-pressed', String(on)); use.setAttribute('aria-label', on ? 'Comparing with your zone' : 'Compare with your zone'); head.append(use);
    const t = el('table', 'gv-table'), tb = el('tbody');
    for (const r of G.zoneRows(z)) {
      const row = el('tr'), th = el('th', '', r.name); th.scope = 'row';
      row.append(th, el('td', 'num', G.goalText({ goal: r.span[0], span: r.span, unit: r.unit })), el('td', 'num', r.close ? 'they agree' : 'they differ')); tb.append(row);
    }
    t.append(tb); card.append(t);
    card.append(el('p', 'small muted', 'Where they agree is likely part of what you like. Where they differ, there is more than one way to do it.'));
    if (on) card.append(bandRow(z, 'your zone'));
    return card;
  }
  // The comparison on a reading's result; hidden while no voice is picked
  function mount(host, rec) {
    const v = picked(); host.hidden = !v; host.className = 'gv'; host.textContent = ''; if (!v) return;
    const rows = G.compare(rec, v.m), head = el('div', 'section-head');
    head.append(el('h4', '', `Next to ${v.name}`));
    if (v.blob) { const pl = button('btn sm', '▶ Hear it', () => Play.toggle(pl, v.blob)); head.append(pl); }
    const t = el('table', 'gv-table'), tr = (cells, tag) => { const r = el('tr'); cells.forEach((c, i) => { const e = el(i ? tag : 'th', i ? 'num' : '', c); e.scope = tag === 'th' ? 'col' : i ? '' : 'row'; if (!e.scope) e.removeAttribute('scope'); r.append(e); }); return r; };
    const th = el('thead'), tb = el('tbody'); th.append(tr(['', 'You', 'Goal', v.id === ZONE ? 'Your zone is' : 'Goal voice is'], 'th'));
    const val = (x, u) => (x == null ? '–' : x + u);
    rows.forEach(r => tb.append(tr([r.name, val(r.you, r.unit), G.goalText(r), G.gapText(r)], 'td')));
    t.append(th, tb);
    host.append(head, t, el('p', 'small muted', 'A direction to explore, not a score. A different microphone, room or script moves these numbers too.'));
  }
  window.VTGoalUI = { init, mount, picked, render };
})();
