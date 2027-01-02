// Comparing clips, scoring tries and the coach's messages (overlay/clipcoach.js).
const K = require('../overlay/clipcoach.js'), P = require('../src/passage.js'), D = require('../src/dsp.js');
let bad = 0; const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) bad++; };
const fs = 24000;
// a buzz through three resonances, k scales them (higher is brighter); hz may be a function of time
const voice = (hz, k, sec = 2) => { const n = sec * fs, x = new Float32Array(n + fs * 0.4), R = [[660 * k, 90], [1700 * k, 110], [2500 * k, 160]].map(([f, b]) => { const r = Math.exp(-Math.PI * b / fs); return { a: 2 * r * Math.cos(2 * Math.PI * f / fs), b: -r * r, y: 0, z: 0 }; }); let ph = 0;
  for (let i = 0; i < n; i++) { ph += (typeof hz === 'function' ? hz(i / fs) : hz) / fs; let v = 0; if (ph >= 1) { ph -= 1; v = 1; } for (const r of R) { const y = v + r.a * r.y + r.b * r.z; r.z = r.y; r.y = y; v = y * 0.25; } x[i + fs * 0.1] = v; }
  const m = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0); return x.map((v) => v / m * 0.5 + (Math.random() - 0.5) * 1e-3); };
const good = K.measure(voice(225, 1.15), fs), low = K.measure(voice(170, 1.15), fs), slide = K.measure(voice((t) => 220 - 35 * t, 1.15), fs);
check(Math.abs(good.f0 - 225) < 4 && Math.abs(low.f0 - 170) < 4 && good.inb > 0.9 && low.inb < 0.1, `pitch measured: ${good.f0.toFixed(1)}, ${low.f0.toFixed(1)}`);
check(good.pts.length > 30 && good.pts.some((p) => p.f0 > 200) && K.measure(new Float32Array(fs), fs) === null, 'points for the graph, and silence gives nothing');
check(slide.parts[0] > slide.parts[2] + 25, 'a slide shows in the thirds: ' + slide.parts.map(Math.round));
const M = (f0, res, o = {}) => ({ f0, res, breath: 40, dur: 2, low: f0 - 20, high: f0 + 20, inb: 0.5, parts: [f0, f0, f0], pts: [], ...o });
check(/matters most is pitch: your MVP is 50 Hz higher, and its resonance is 10 brighter/.test(K.verdict(M(220, 60), M(170, 50))), K.verdict(M(220, 60), M(170, 50)));
check(/resonance: your MVP is 25 brighter\.$/.test(K.verdict(M(220, 65), M(222, 40))), K.verdict(M(220, 65), M(222, 40)));
check(/matters most is pitch/.test(K.verdict(M(212, 75), M(168, 52))) && /biggest difference is resonance/.test(K.verdict(M(212, 75), M(215, 55))), 'the gap to the goal leads, not the largest number');
check(/close in pitch/.test(K.verdict(M(220, null), M(222, 40))) && /from 210 to 160 Hz/.test(K.verdict(M(220, 60), M(185, 60, { parts: [210, 185, 160] }))), 'close clips and a falling end are named');
const j = K.judge(M(205, 55), M(170, 45)), worse = K.judge(M(160, 45), M(180, 45)), same = K.judge(M(172, 45), M(170, 45)), blind = K.judge(M(205, null), M(170, 45)), high = K.judge(M(300, 60), M(240, 60));
check(j.closer && j.on && j.f0 === '35 Hz higher' && worse.closer === false && same.closer === null && same.f0 === 'about the same', 'tries: closer, further, too close to call');
check(blind.closer === null && !blind.on && K.judge(M(205, null), M(170, 45), 'pitch').on && high.closer === false, 'an unread resonance is never counted as a success, and too high is off the goal');
check(K.kind(M(170, 60), 'both') === 'low' && K.kind(M(215, 40), 'both') === 'dark' && K.kind(M(215, 60), 'both') === null && K.kind(M(300, 60), 'both') === 'high', 'what to work on');
const pron = D.pronIndex(require('../data/pron.json')), rec = K.measureWords(voice(210, 1.15), fs, [{ text: 'red', a: 0.1, b: 1 }, { text: 'bed.', a: 1, b: 2 }], pron);
check(P.rowsOf(rec).length === 2 && Math.abs(rec.byWord[0][1] - 210) < 5 && rec.byWord[1][0] === 'bed.', 'words measured: ' + JSON.stringify(rec.byWord));
const c = { best: { m: M(220, 60) }, weak: { m: M(170, 45), rec }, tries: [{ m: M(190, 50), of: 'weak' }], focus: 'both' }, msg = K.messages(c, [{ role: 'user', text: 'Compare them' }, { role: 'assistant', text: 'a' }, { role: 'user', text: 'b' }]);
check(msg.length === 3 && /Compare them$/.test(msg[0].content) && /1\. red \| 210/.test(msg[0].content) && /pitch 190 Hz/.test(msg[0].content) && msg[2].content === 'b', 'the coach gets both clips, the words, the tries and the chat');
if (bad) { console.log(bad + ' failed'); process.exit(1); }
