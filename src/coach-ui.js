// "Coach me" on a reading's result: a chat with Claude about that reading. Inside a claude.ai Artifact it asks Claude
// through the page's own connection (the viewer's account, after they allow it). Anywhere else there is no Claude to ask, so
// it offers the same summary to copy. app.js calls mount() each time it draws a result.
(function () {
  const C = window.VTCoach;
  const CHATS = 'voicecoach.chats', CHATS_MAX = 20;
  const inClaude = () => !!(window.claude && typeof window.claude.use === 'function');
  const WHY = {
    not_granted: 'Claude isn\'t allowed on this page, so there is no coaching here. Reload the page to be asked again.',
    rate_limited: 'Claude is busy or you\'ve reached a usage limit. Wait a few minutes, then try again.',
  };
  let live = null; // { id, goal, host, abort } while Claude is answering
  const drafts = {}; // half-typed messages by reading, so redrawing the result doesn't lose them

  // Chats stay in this browser with the readings; the ones of deleted readings go too
  function load() { try { const c = JSON.parse(localStorage.getItem(CHATS) || '{}'); return c && typeof c === 'object' && !Array.isArray(c) ? c : {}; } catch (e) { return {}; } }
  function save(all) {
    const keep = Object.entries(all).sort((a, b) => (a[1].at < b[1].at ? 1 : -1)).slice(0, CHATS_MAX);
    try { localStorage.setItem(CHATS, JSON.stringify(Object.fromEntries(keep))); } catch (e) {}
  }
  function chatOf(id) { const c = load()[id]; return c && Array.isArray(c.turns) ? c.turns : []; }
  function keep(id, turns) { const all = load(); if (turns.length) all[id] = { at: new Date().toISOString(), turns }; else delete all[id]; save(all); }
  function prune(ids) { const all = load(), gone = Object.keys(all).filter(k => !ids.has(k)); if (gone.length) { gone.forEach(k => delete all[k]); save(all); } }
  function forget(id) { if (live && live.id === id) { live.abort.abort(); live = null; } keep(id, []); }

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b; };

  // host: where the panel goes. x: { rec, goal, band, res, spots, history, vowelName, why, exercises: [{ id, name }], ids (all
  // reading ids), notes(), setNotes(text), open(id) }
  function mount(host, x) {
    // the result is redrawn in place (a reference voice loading, say): a panel still being answered moves across
    if (live && live.id === x.rec.id && live.goal === x.goal) { host.replaceWith(live.host); return live.host.coach; }
    if (live) { live.abort.abort(); live = null; }
    prune(x.ids);
    const id = x.rec.id, prev = x.history.at(-1), ids = x.exercises.map(e => e.id);
    const ctx = () => {
      const said = prev ? chatOf(prev.id).filter(m => m.role === 'assistant').at(-1) : null;
      return Object.assign({}, x, { notes: x.notes(), lastAdvice: said ? C.readReply(said.text, ids).text : '' });
    };
    let turns = chatOf(id), note = '';
    host.textContent = ''; host.className = 'cc';
    const head = el('div', 'section-head'); head.append(el('h4', '', 'Your coach'));
    const log = el('div', 'cc-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-label', 'Chat with your coach');
    const status = el('p', 'small muted cc-status'); status.setAttribute('role', 'status');
    const foot = el('div', 'cc-foot');
    const about = el('details', 'cc-about'), area = el('textarea');
    about.append(el('summary', '', 'What your coach should know about you'));
    area.id = 'cc-notes'; area.rows = 3; area.maxLength = C.NOTES_MAX; area.value = x.notes() || '';
    area.placeholder = 'For example: cues from your voice lessons, what you\'re working on, what to avoid';
    area.setAttribute('aria-label', 'What your coach should know about you');
    area.addEventListener('change', () => x.setNotes(area.value.trim()));
    about.append(area, el('p', 'small muted', 'Saved in this browser and sent with each coaching message.'));
    host.append(head, log, status, foot, about);

    const busy = () => !!(live && live.id === id);
    const alive = () => host.isConnected;
    function bubble(m) {
      const mine = m.role === 'user', r = mine ? { text: m.text } : C.readReply(m.text, ids), b = el('div', 'cc-msg ' + (mine ? 'me' : 'coach'));
      b.append(el('p', '', r.text));
      const ex = r.exercise && x.exercises.find(e => e.id === r.exercise);
      if (ex) b.append(button('btn sm', `Practise: ${ex.name}`, () => x.open(ex.id)));
      return b;
    }
    function paint() {
      log.replaceChildren(...turns.map(bubble)); log.hidden = !turns.length;
      status.textContent = note;
      foot.replaceChildren();
      if (!inClaude()) {
        status.textContent = note || 'Coaching works when this page is opened in Claude. Here you can copy this reading\'s numbers and paste them into a Claude chat.';
        foot.append(button('btn sm primary', 'Copy for Claude', async () => {
          try { await navigator.clipboard.writeText(C.opening(ctx())); note = 'Copied. Paste it into a chat with Claude.'; } catch (e) { note = 'Your browser blocked copying.'; }
          paint();
        }));
        return;
      }
      if (busy()) { foot.append(button('btn sm', 'Stop', () => { const l = live; live = null; if (l) l.abort.abort(); note = ''; paint(); })); return; }
      if (!turns.length) {
        if (!note) status.textContent = x.rec.heard ? 'Claude gets this recording\'s transcript and numbers, never the audio. Leave out anything you\'d rather not share.' : 'Claude gets this reading\'s words and numbers, never your audio.';
        foot.append(button('btn primary', 'Coach me', () => ask()));
        return;
      }
      if (turns.at(-1).role === 'user') { foot.append(button('btn sm primary', 'Try again', () => ask())); return; }
      const form = el('form', 'cc-form'), input = el('textarea'), send = el('button', 'btn primary', 'Send');
      input.id = 'cc-input'; input.rows = 2; input.maxLength = 2000; input.value = drafts[id] || ''; input.setAttribute('aria-label', 'Message your coach'); input.placeholder = 'Ask about a word, or say how it felt';
      input.addEventListener('input', () => { drafts[id] = input.value; });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      send.type = 'submit';
      form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value.trim(); if (!t) return; delete drafts[id]; turns = turns.concat({ role: 'user', text: t }); keep(id, turns); ask(true); });
      form.append(input, send); foot.append(form);
    }
    async function ask(focus) {
      if (busy()) return;
      const me = live = { id, goal: x.goal, host, abort: new AbortController() }, mine = () => live === me;
      if (area.value.trim() !== (x.notes() || '')) x.setNotes(area.value.trim());
      note = 'Connecting to Claude…'; paint();
      const wip = el('div', 'cc-msg coach'), p = el('p'); wip.append(p);
      try {
        const sample = await window.claude.use('sample');
        if (!mine()) return;
        if (!sample) { live = null; note = 'Claude can\'t be reached from here. Open this page on claude.ai in a web browser.'; paint(); return; }
        note = status.textContent = `Your coach is looking at your ${x.rec.heard ? 'recording' : 'reading'}…`;
        const res = await sample(C.messages(ctx(), turns), { cache: false, signal: me.abort.signal,
          onText: ({ text }) => { if (!mine()) return; if (!wip.isConnected) { log.hidden = false; log.append(wip); } p.textContent = C.readReply(text, ids).text; } });
        if (!mine()) return;
        live = null;
        if (!C.readReply(res.text, ids).text) note = 'Claude sent an empty answer. Try again.';
        else { turns = turns.concat({ role: 'assistant', text: res.text }); keep(id, turns); note = res.truncated ? 'That answer was cut short.' : ''; }
      } catch (err) {
        if (!mine()) return;
        live = null; note = WHY[err && err.code] || 'Claude couldn\'t answer just now. Try again in a moment.';
      }
      if (!alive()) return;
      paint();
      if (focus) { const i = host.querySelector('#cc-input'); if (i) i.focus({ preventScroll: true }); }
    }
    // Ask about words a to b of the reading (from "Word by word")
    async function part(a, b, quote) {
      host.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (busy()) { note = status.textContent = 'Your coach is still answering. Ask again in a moment.'; return; }
      const t = C.partAsk(a, b, quote);
      if (!inClaude()) {
        try { await navigator.clipboard.writeText(C.opening(ctx(), t)); note = 'Copied, with a question about that part. Paste it into a chat with Claude.'; } catch (e) { note = 'Your browser blocked copying.'; }
        return paint();
      }
      turns = (turns.length && turns.at(-1).role === 'user' ? turns.slice(0, -1) : turns).concat({ role: 'user', text: t }); keep(id, turns); ask();
    }
    paint();
    return (host.coach = { part });
  }
  window.VTCoachUI = { mount, forget };
})();
