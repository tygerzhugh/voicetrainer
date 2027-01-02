// Line by line: how a passage is cut up, and when a try counts as on the goal. node test/ladder.test.js
const L = require('../src/ladder.js'), T = require('../data/texts.json');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const split = (t) => t.split(/\s+/).filter(Boolean), g = { goal: 'fem', pitch: [200, 252], res: [52, 100] };
const ws = (...xs) => xs.map(([p, r]) => ({ p, r }));

for (const t of (T.texts || T)) {
  const w = split(t.body), ls = L.lines(w);
  let at = 0; const whole = ls.every(l => { const ok = l.a === at && l.b >= l.a; at = l.b + 1; return ok; }) && at === w.length;
  check(whole && ls.every(l => l.b - l.a < 11), `${t.title}: every word is in one line, none over 11 words`);
}
const w = split('Hi. When the sun shines, we walk home.'), ls = L.lines(w);
check(ls.length === 1 && ls[0].b === w.length - 1, 'a tiny sentence joins the next line');
const ln = { a: 0, b: 4 }, five = split('the cat sat on mats');
check(L.parts(five, ln, 'words').map(p => five[p.a]).join() === 'cat,sat,mats', 'word by word leaves out the little words');
check(JSON.stringify(L.parts(five, ln, 'pairs')) === '[{"a":0,"b":1},{"a":2,"b":3},{"a":3,"b":4}]', 'pairs cover an odd line');
check(L.parts(five, ln, 'all').length === 1, 'whole is one part');

check(L.judge(ws([215, 60], [190, 60], [240, 60], [180, 60]), g, 'pitch').ok, 'speech may rise and fall: half the words inside and the middle inside is on the goal');
const low = L.judge(ws([170, 60], [180, 60], [240, 60]), g, 'pitch');
check(!low.ok && /low/.test(L.say(low, ['a', 'b', 'c'], g, 'pitch')), 'mostly low is not, and it says so');
const mixed = L.judge(ws([300, 60], [170, 60], [170, 60], [215, 60], [170, 60]), g, 'pitch');
check(!/“one”/.test(L.say(mixed, ['one', 'two', 'three', 'four', 'five'], g, 'pitch')), 'a high word is never called low');
const two = ws([215, 30], [220, 35], [230, 40]);
check(L.judge(two, g, 'pitch').ok && !L.judge(two, g, 'res').ok && !L.judge(two, g, 'both').ok, 'only what you chose to count decides');
check(L.judge(ws([215, null]), g, 'both').ok && L.judge(ws([215, null]), g, 'res').unread, "a word too short for resonance isn't a miss");
check(L.judge(ws([215, 60], [null, null], [null, null], [null, null], [null, null], [null, null]), g, 'pitch').ok === false, "one readable word can't turn a whole line green");
check(L.judge(ws([100, 30], [110, 35], [105, 30]), { goal: 'masc', pitch: [90, 130], res: [0, 40] }, 'both').ok, 'the other goal works the other way round');

let m = L.mark({}, 'k', L.judge(two, g, 'both'));
check(L.green(m, 'k', 'pitch') && !L.green(m, 'k', 'res') && !L.green(m, 'k', 'both'), 'a line is green for each measure on its own');
m = L.mark(m, 'k', L.judge(ws([215, null], [220, null], [215, null]), g, 'res'));
check(L.green(m, 'k', 'pitch') && m.k.r === 0, 'a try with no resonance leaves that mark alone');
check(L.key(['Hi,', 'you!'], { a: 0, b: 1 }) === L.key(['x', 'hi', 'You'], { a: 1, b: 2 }), 'a line is known by its words, not its place or commas');
if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
