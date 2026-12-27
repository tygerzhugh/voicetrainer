// A quick reset for a snippet that slipped (a focus spot): which word to fix first and how, from what was off about it.
// Pure text and numbers, no page. Used by the reader's prep pane; tested in test/spottips.test.js
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const BACK = ['V', 'o', 'c', 'a', 'U', 'u'], FRONT = ['i', 'I', 'e', 'E', 'ae'];
  const bare = (t) => t.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');

  // Little words are poor practice on their own, so one is picked only when it is far worse than the rest
  const SMALL = new Set('a an the and or but of in on at to by for from with as is am are was be it its he she we you i my your his her our their this that so if'.split(' '));
  // The word to start with: the one furthest from the goal, by its place in the snippet, or -1 when nothing was off.
  // gaps: [{ r, p }] points each word misses the goal by; why: 'resonance' | 'pitch' | 'both'
  function worst(words, gaps, why) {
    let at = -1, most = 0;
    gaps.forEach((g, i) => { const v = (why !== 'pitch' ? g.r : 0) + (why !== 'resonance' ? g.p : 0), w = SMALL.has(bare(words[i]).toLowerCase()) ? v / 2 : v; if (w > most) { most = w; at = i; } });
    return at;
  }
  // o: { words: [text], gaps, why, goal: 'fem' | 'masc', band: [lo, hi] Hz, vowels: (text) => [vowel key] }
  // -> { word (or null), hint: one line, steps: [text], notes: [text] }
  function reset(o) {
    const fem = o.goal !== 'masc', at = worst(o.words, o.gaps, o.why), n = o.words.length, word = at >= 0 ? bare(o.words[at]) : null;
    const gap = at >= 0 ? o.gaps[at] : { r: 0, p: 0 }, q = word ? `"${word}"` : 'the word that slipped';
    const res = o.why !== 'pitch' && (at < 0 || gap.r > 0), pitch = o.why !== 'resonance' && (at < 0 || gap.p > 0);
    const shape = fem ? 'small and bright' : 'big and dark', cue = fem ? 'hee' : 'huh', hz = `${o.band[0]} and ${o.band[1]} Hz`;
    const steps = [];
    if (res) steps.push(`Whisper the snippet once, ${shape}. No voice yet.`);
    if (pitch) steps.push(`Hum one easy note between ${hz}, watching the pitch above.`);
    steps.push(`Say only ${q}, slow and quiet, ${res && pitch ? 'on that note and in that shape' : pitch ? 'on that note' : 'in that same shape'}. Repeat it until it feels easy.`);
    if (at > 0) steps.push(`Back up and run into it: "${o.words.slice(Math.max(0, at - 2), at + 1).map(bare).join(' ')}". ${res ? 'You want to arrive already in the shape.' : 'Keep the note going as you arrive.'}`);
    else if (at === 0) steps.push(res ? `It's the first word, so whisper "${cue}" and go straight into it.` : 'It\'s the first word, so hum the note and go straight into it.');
    steps.push(fem ? 'Say the whole snippet at normal speed, as light at the end as at the start.' : 'Say the whole snippet at normal speed, as relaxed at the end as at the start.');

    const notes = [], vs = word ? o.vowels(word) : [];
    if (fem && at >= 0 && n > 2 && at >= n - 2) notes.push(`${q[0] === '"' ? q : 'It'} comes near the end of the snippet, where air often runs low. Breathe in just before you start, and imagine the sentence carries on.`);
    if (res && fem && vs.some(v => BACK.includes(v))) notes.push(`The vowel in ${q} pulls your tongue back, which darkens it. Keep the tip behind your bottom front teeth and round your lips less.`);
    if (res && !fem && vs.some(v => FRONT.includes(v))) notes.push(`The vowel in ${q} pulls your tongue forward, which brightens it. Keep your lips relaxed and your throat open.`);
    if (pitch && !res) notes.push(fem ? 'Only the pitch dropped here, so keep the resonance you have and lift the note.' : 'Only the pitch rose here, so keep the resonance you have and lower the note.');
    const first = res && pitch ? `whisper it ${shape}, then say it on a note between ${hz}` : pitch ? `hum a note between ${hz}, then say it there` : `whisper it ${shape}, then add voice`;
    return { word, hint: word ? `Start with ${q}: ${first}.` : `To reset: ${first}.`, steps, notes };
  }

  const api = { reset, worst };
  if (node) module.exports = api;
  else root.VTSpotTips = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
