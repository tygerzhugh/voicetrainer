// "Word by word" on a reading's result: the passage as you'd read it, with four small graphs under every word, stretches
// marked to hear again or work on, and a bar to play, loop, keep or ask Claude about whatever is picked. The numbers come
// from passage.js. Also "Kept clips", the few stretches a person chose to keep. app.js mounts both.
(function () {
  const P = window.VTPassage;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b; };
  const HIDE = 'voicecoach.lanes'; // graphs switched off, remembered in this browser
  const hidden = () => { try { return (localStorage.getItem(HIDE) || '').split(',').filter(Boolean); } catch (e) { return []; } };
  const pct = (v) => (v * 100).toFixed(1) + '%';

  // x: { rec, goals (for P.lanes), spots: [{ a, b }] to work on, about (html for the info badge), ask(a, b, quote), keep(a, b, quote, stats) -> Promise<text to show> }
  // Returns { audio(ctl) }: called once the recording can be played, ctl: { play(a, b, { word(i), end() }), stop() }.
  function mount(host, x) {
    const rows = P.rowsOf(x.rec), all = P.lanes(x.goals).filter(l => rows.some(r => P.valueOf(r, l.key) != null));
    host.className = 'pg'; host.textContent = '';
    if (!all.length) { host.hidden = true; return { audio() {} }; }
    const best = P.bestSpots(rows, all, x.spots);
    let sel = null, open = false, ctl = null, playing = false, looping = false, timer = 0, note = '';

    const head = el('div', 'section-head'), h = el('h4', '', 'Your reading, word by word'); h.insertAdjacentHTML('beforeend', x.about);
    head.append(h);
    const key = el('p', 'small muted pg-key');
    key.innerHTML = '<span><i class="pg-k on"></i>on your goal</span><span><i class="pg-k off"></i>off it</span><span><i class="pg-k band"></i>goal zone</span><span>empty: nothing to read</span>';
    const picks = el('div', 'pg-picks');
    const pick = (cls, title, list) => {
      if (!list.length) return;
      const row = el('div', 'pg-pickrow'); row.append(el('b', 'small', title));
      for (const s of list) { const b = button('chip pg-chip ' + cls, `▶ ${P.quote(rows, s.a, s.b)}`, () => { choose(s.a, s.b); play(); reveal(); }); b.dataset.a = s.a; row.append(b); }
      picks.append(row);
    };
    pick('best', 'Went best', best); pick('work', 'To work on', x.spots);
    const toggles = el('div', 'pg-lanes'); toggles.setAttribute('role', 'group'); toggles.setAttribute('aria-label', 'Graphs to show');
    const text = el('div', 'pg-text');
    const bar = el('div', 'pg-bar');
    host.append(head, picks, toggles, key, text, bar);

    const say = (r) => {
      if (r.gone) return `${r.text}: ${r.gone}`;
      return `${r.text}: ` + all.map(l => { const v = P.valueOf(r, l.key); return v == null ? null : `${l.name.toLowerCase()} ${v}${l.unit}${l.on(v) ? '' : ', off your goal'}`; }).filter(Boolean).join('; ');
    };
    const inAny = (list, i) => list.some(s => i >= s.a && i <= s.b);
    const cells = rows.map((r, i) => {
      const b = button('pg-w' + (inAny(best, i) ? ' best' : inAny(x.spots, i) ? ' work' : '') + (r.gone ? ' gone' : ''), '', () => tap(i));
      b.setAttribute('aria-label', say(r)); b.title = say(r);
      b.append(el('span', 'pg-t', r.text));
      for (const l of all) {
        const lane = el('span', 'pg-l'), v = P.valueOf(r, l.key); lane.dataset.k = l.key;
        lane.style.setProperty('--lo', pct(l.at(l.band[0]))); lane.style.setProperty('--hi', pct(1 - l.at(l.band[1])));
        if (v != null) { const m = el('i', l.on(v) ? 'on' : 'off'); m.style.setProperty('--at', l.at(v).toFixed(3)); if (l.key === 'res' && r.rough) m.classList.add('rough'); lane.append(m); }
        b.append(lane);
      }
      return b;
    });
    text.append(...cells);
    // each line of the passage gets its graphs named in the margin, wherever the words happen to wrap
    let tags = [], width = 0;
    function label() {
      tags.forEach(t => t.remove()); tags = [];
      const off = hidden(), shown = all.filter(l => !off.includes(l.key)); let top = null;
      for (const c of cells) {
        if (c.offsetTop === top) continue; top = c.offsetTop;
        const g = el('span', 'pg-tags'); g.setAttribute('aria-hidden', 'true'); g.style.top = top + 'px';
        g.append(el('span', 'pg-t'), ...shown.map(l => el('span', 'pg-tag', l.tag)));
        tags.push(g);
      }
      text.append(...tags);
    }
    function lanesShown() {
      const off = hidden();
      for (const l of all) text.classList.toggle('no-' + l.key, off.includes(l.key));
      toggles.replaceChildren(...all.map(l => {
        const on = !off.includes(l.key), b = button('chip', `${on ? '✓ ' : ''}${l.name}`, () => {
          const now = hidden(), next = on ? now.concat(l.key) : now.filter(k => k !== l.key);
          if (all.every(a => next.includes(a.key))) return; // keep at least one
          try { localStorage.setItem(HIDE, next.join(',')); } catch (e) {}
          lanesShown(); const t = [...toggles.children][all.indexOf(l)]; if (t) t.focus({ preventScroll: true });
        });
        b.setAttribute('aria-pressed', String(on)); return b;
      }));
      label();
    }
    // first tap picks a word, the next one stretches the pick to there, the one after starts again
    function tap(i) {
      if (sel && open && i !== sel.a) choose(Math.min(sel.a, i), Math.max(sel.a, i));
      else { choose(i, i); open = true; }
    }
    function choose(a, b) { stop(); sel = { a, b }; open = false; note = ''; paint(); }
    const reveal = () => { const c = sel && cells[sel.a]; if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    const lit = (i) => cells.forEach((c, k) => c.classList.toggle('now', k === i));
    function stop() { clearTimeout(timer); const was = playing; playing = false; lit(-1); if (was && ctl) ctl.stop(); }
    function play() {
      if (!ctl || !sel) return;
      clearTimeout(timer); playing = true; const s = sel;
      ctl.play(s.a, s.b, { word: lit, end: () => {
        if (!playing || sel !== s) return;
        lit(-1);
        if (looping && host.isConnected) timer = setTimeout(() => { if (playing) play(); }, 450); else { playing = false; paint(); }
      }, taken: () => { clearTimeout(timer); playing = false; lit(-1); paint(); } });
      paint();
    }
    function paint() {
      cells.forEach((c, i) => { const on = !!sel && i >= sel.a && i <= sel.b; c.classList.toggle('sel', on); c.setAttribute('aria-pressed', String(on)); });
      bar.replaceChildren(); bar.classList.toggle('active', !!sel);
      if (!sel) { bar.append(el('p', 'small muted', 'Tap a word, then another to pick everything between them.')); return; }
      const st = P.partStats(rows, all, sel.a, sel.b), q = P.quote(rows, sel.a, sel.b), one = sel.a === sel.b;
      const top = el('div', 'pg-top'), info = el('div', 'pg-info'), x0 = button('btn sm ghost', '✕', () => { stop(); sel = null; paint(); }); x0.setAttribute('aria-label', 'Clear the picked part');
      top.append(info, x0); info.append(el('q', '', q));
      const nums = all.filter(l => st[l.key] != null).map(l => `${l.name.toLowerCase()} ${st[l.key]}${l.unit}`).join(' · ');
      info.append(el('span', 'small muted', (rows[sel.a].gone && one ? rows[sel.a].gone : nums || 'nothing could be read here') + (open ? ' · tap another word to pick a longer part' : '')));
      const btns = el('div', 'pg-btns');
      if (ctl) {
        btns.append(button('btn sm primary', playing ? '■ Stop' : '▶ Play', () => { if (playing) { stop(); paint(); } else play(); }));
        const lp = button('btn sm', `${looping ? '✓ ' : ''}Loop`, () => { looping = !looping; paint(); }); lp.setAttribute('aria-pressed', String(looping)); btns.append(lp);
        const kp = button('btn sm', 'Keep clip', async () => { kp.disabled = true; note = await x.keep(sel.a, sel.b, q, st); paint(); }); btns.append(kp);
      }
      btns.append(button('btn sm', 'Ask coach', () => { stop(); paint(); x.ask(sel.a, sel.b, q); }));
      bar.append(top, btns);
      const status = el('p', 'small pg-note', note || (ctl ? '' : 'There is no recording of this reading here, so it can\'t be played.')); status.setAttribute('role', 'status'); bar.append(status);
    }
    const canPlay = () => host.classList.toggle('has-audio', !!ctl);
    lanesShown(); paint();
    if (window.ResizeObserver) new ResizeObserver(() => { if (text.clientWidth !== width) { width = text.clientWidth; label(); } }).observe(text);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (host.isConnected) label(); });
    return { audio(c) { ctl = c; canPlay(); paint(); } };
  }

  // ---- Kept clips: only what someone pressed Keep on, in this browser (IndexedDB), until they delete it ----
  const KEPT_MAX = 30;
  const Kept = {
    mem: null, db: null, el: null, audio: null, on: null,
    open() {
      if (!this.db) this.db = new Promise((res) => {
        try {
          const rq = indexedDB.open('voicetrainer-kept', 1);
          rq.onupgradeneeded = () => rq.result.createObjectStore('k', { keyPath: 'id' });
          rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); rq.onblocked = () => res(null);
        } catch (e) { res(null); }
      });
      return this.db;
    },
    // runs one request on the store; resolves to its result, or undefined when there's no storage or it failed
    async run(mode, f) {
      const db = await this.open(); if (!db) return undefined;
      return new Promise((res) => { try { const tx = db.transaction('k', mode), rq = f(tx.objectStore('k')); tx.oncomplete = () => res(rq.result === undefined ? null : rq.result); tx.onerror = tx.onabort = () => res(undefined); } catch (e) { res(undefined); } });
    },
    async all() { if (!this.mem) this.mem = (await this.run('readonly', s => s.getAll())) || []; return this.mem; },
    async add(clip) {
      const list = await this.all();
      if (list.length >= KEPT_MAX) return `You have ${KEPT_MAX} kept clips, the most this browser holds. Delete one under Kept clips first.`;
      list.push(clip);
      const ok = await this.run('readwrite', s => s.put(clip)); this.render();
      return ok === undefined ? 'Kept until you close this page: this browser wouldn\'t store it.' : 'Kept. Find it under Kept clips, below your readings.';
    },
    async remove(id) { this.stop(); this.mem = (await this.all()).filter(c => c.id !== id); await this.run('readwrite', s => s.delete(id)); this.render(); },
    stop() { if (this.audio) { this.audio.pause(); URL.revokeObjectURL(this.audio.src); this.audio = null; } if (this.on) { this.on.textContent = '▶ Play'; this.on = null; } },
    // hooks: { save(blob, name), hush() stops anything else playing }
    init(box, hooks) { this.el = box; this.hooks = hooks; this.render(); },
    async render() {
      const box = this.el; if (!box) return;
      this.stop(); const list = (await this.all()).slice().sort((a, b) => (a.at < b.at ? 1 : -1));
      box.hidden = !list.length; if (!list.length) { box.textContent = ''; return; }
      const head = el('div', 'section-head'); head.append(el('h3', '', 'Kept clips'), el('span', 'small muted', 'Only in this browser'));
      const ul = el('ul', 'fs-list');
      for (const c of list) {
        const li = el('li', 'fs-item'), t = el('div', 'fs-text'), s = c.stats || {};
        const nums = [s.pitch != null ? `${s.pitch} Hz` : '', s.res != null ? `resonance ${s.res}` : ''].filter(Boolean).join(', ');
        t.append(el('q', '', c.quote), el('span', 'small muted', [c.title, new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), nums].filter(Boolean).join(' · ')));
        const btns = el('div', 'fs-btns');
        const pl = button('btn sm', '▶ Play', () => {
          if (this.on === pl) return this.stop();
          this.stop(); this.hooks.hush();
          const a = this.audio = new Audio(URL.createObjectURL(c.blob)); this.on = pl; pl.textContent = '■ Stop';
          a.onended = a.onerror = () => { if (this.audio === a) this.stop(); };
          a.play().catch(() => { if (this.audio === a) this.stop(); });
        });
        const del = button('btn sm ghost', 'Delete', () => { if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Tap again'; return; } this.remove(c.id); });
        btns.append(pl, button('btn sm ghost', 'Save', () => this.hooks.save(c.blob, c.quote)), del);
        li.append(t, btns); ul.append(li);
      }
      box.replaceChildren(head, ul);
    },
  };
  window.VTPassageUI = { mount, Kept };
})();
