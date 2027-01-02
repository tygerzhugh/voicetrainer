// A small store for clips a person chose to keep in this browser (IndexedDB), oldest first in all(). Without IndexedDB they
// last until the page is closed. Used for Kept clips (passage-ui.js) and Goal voices (goalvoice-ui.js).
(function () {
  window.VTClipStore = function (name) {
    let mem = null, db = null;
    const open = () => db || (db = new Promise((res) => {
      try {
        const rq = indexedDB.open(name, 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('k', { keyPath: 'id' });
        rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); rq.onblocked = () => res(null);
      } catch (e) { res(null); }
    }));
    // one request on the store; resolves to its result (null for none), or undefined when there's no storage or it failed
    async function run(mode, f) {
      const d = await open(); if (!d) return undefined;
      return new Promise((res) => { try { const tx = d.transaction('k', mode), rq = f(tx.objectStore('k')); tx.oncomplete = () => res(rq.result === undefined ? null : rq.result); tx.onerror = tx.onabort = () => res(undefined); } catch (e) { res(undefined); } });
    }
    async function all() { if (!mem) { const got = (await run('readonly', s => s.getAll())) || []; if (!mem) mem = got; } return mem; }
    return {
      all,
      // true once stored, false when it will only last until the page closes. The same id replaces the old one.
      async put(x) { const l = await all(), i = l.findIndex(c => c.id === x.id); if (i < 0) l.push(x); else l[i] = x; return (await run('readwrite', s => s.put(x))) !== undefined; },
      async remove(id) { mem = (await all()).filter(c => c.id !== id); await run('readwrite', s => s.delete(id)); },
    };
  };
  // Plays one kept clip at a time; its button turns into Stop while it plays. hush(): stops anything else playing.
  const Play = window.VTClipPlay = {
    audio: null, btn: null, was: '', hush: () => {},
    stop() { if (this.audio) { this.audio.pause(); URL.revokeObjectURL(this.audio.src); this.audio = null; } if (this.btn) { this.btn.textContent = this.was; this.btn = null; } },
    toggle(btn, blob) {
      if (this.btn === btn) return this.stop();
      this.stop(); this.hush();
      const a = this.audio = new Audio(URL.createObjectURL(blob)); this.btn = btn; this.was = btn.textContent; btn.textContent = '■ Stop';
      a.onended = a.onerror = () => { if (this.audio === a) this.stop(); };
      a.play().catch(() => { if (this.audio === a) this.stop(); });
    },
  };
})();
