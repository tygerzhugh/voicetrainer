// A recording's transcript: how it breaks into lines, and which changes of voice get marked. node test/recording.test.js
const R = require('../src/recording.js'), P = require('../src/passage.js'), C = require('../src/coach.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const lanes = P.lanes({ goal: 'fem', pitch: [200, 252], res: [52, 75], breath: [40, 63] });
// lines of [text, pitch, resonance, breathiness], one second between them
function make(ls) {
  const words = [], byWord = [], bw = []; let t = 0;
  for (const [text, p, r, b] of ls) { text.split(' ').forEach((w, i) => { words.push({ text: w, a: t, b: t + 0.25, sure: 1 }); byWord.push([w, p && p + (i % 3 - 1) * 4, r && r + (i % 3 - 1) * 3, null]); bw.push(b); t += 0.3; }); t += 1; }
  const rec = { heard: true, title: 'T', seconds: Math.round(t), pitchMedian: 215, pitchP10: 180, pitchP90: 240, resonance: 55, breath: 45, byWord, bw };
  const rows = P.rowsOf(rec), at = R.lines(words), lv = R.levels(rows, at, lanes);
  return { rec, words, rows, at, lv, ch: R.changes(lv, lanes) };
}
const m = make([['So I went to the shop today.', 225, 58, 45], ['It was closed for the day.', 222, 57, 46], ['And then I had to walk home', 185, 45, 47], ['in all of that rain, honestly.', 183, 46, 45], ['Oh no.', 120, 20, 10], ['But the cat was happy though.', 224, 60, 62]]);
check(m.at.length === 6 && m.at[2].a === 13, 'lines break at sentences and at pauses');
const said = m.ch.map(c => `${c.line} ${R.say(c)} ${c.on}`);
check(said.includes('2 Pitch dropped, 222 to 185 Hz false') && said.includes('2 Resonance got darker, 57 to 45 false'), 'a drop in pitch and resonance is marked where it starts: ' + said.join(' | '));
check(!m.ch.some(c => c.line === 1 || c.line === 3 || c.line === 4), 'staying put and a two-word line mark nothing');
check(said.some(s => /^5 Pitch rose, 185 to 224 Hz true/.test(s)) && said.some(s => /^5 Tone got airier/.test(s)), 'coming back is marked too');
const d = make([225, 218, 211, 204, 197, 190, 183].map(p => ['one two three four five.', p, 58, 45]));
check(d.ch.length === 1 && d.ch[0].from === 218 && d.ch[0].to <= 190, 'a slow slide is caught once it adds up');
check(R.lines(Array.from({ length: 40 }, (_, i) => ({ text: 'w' + i + (i === 12 ? ',' : ''), a: i * 0.3, b: i * 0.3 + 0.25 }))).every(l => l.b - l.a < 14), 'a run-on gets broken up');
check(R.share(m.lv, lanes[0]).on === 3 && R.share(m.lv, lanes[0]).of === 5, 'lines on the goal are counted, short ones left out');

const byLine = R.forCoach(m.rows, m.words, m.at, m.lv, m.ch), ctx = { rec: m.rec, goal: 'fem', band: [200, 252], res: [52, 75], vowelName: (k) => k, history: [] };
const o = C.opening(Object.assign({ byLine }, ctx));
check(/recording of themselves talking/.test(o) && /automatic transcript/.test(o) && /CHANGE: Pitch dropped/.test(o) && /WORD BY WORD/.test(o), 'the coach hears it is a recording, with its lines and changes');
check(!/Passage:|EARLIER READINGS|undefined|null|NaN/.test(o), 'and nothing meant for readings');
const big = Object.assign({}, m.rec, { byWord: Array.from({ length: 400 }, () => ['word', 210, 55, null]), bw: Array(400).fill(45) });
check(!/WORD BY WORD/.test(C.opening(Object.assign({ byLine }, ctx, { rec: big }))), 'a long recording goes line by line only');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
