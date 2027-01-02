// Follow my voice: placing heard words in the passage, and keeping pace between them. node test/voicefollow.test.js
const F = require('../src/follow.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const script = 'When the sunlight strikes raindrops in the air, they act as a prism and form a rainbow. The rainbow is a division of white light'.split(' ');
const norm = script.map(w => w.toLowerCase().replace(/[^a-z']/g, '')), heard = (t) => t.split(' ').map((text, i) => ({ text, a: i * 300 }));
const at = (t, from) => { const r = F.locate(norm, heard(t), from); return r && r.i; };
check(at('sunlight strikes raindrops', 2) === 4, 'the last word heard is where you are');
check(at('strikes rain drops in the', 3) === 6, 'a word heard as two does not throw it');
check(at('act as a prism', 2) === 12, 'it catches up when the highlight fell behind');
check(at('sunlight strikes raindrops', 8) === 4, 'it goes back when you start the line again');
check(at('banana telephone', 5) == null, "words that aren't in the passage move nothing");
check(at('the', 14) !== 6 && at('a', 2) == null, 'one little word far away moves nothing');

const fr = (k) => ({ kind: k }), f = new F.PaceFollower(script); let t = 0;
const run = (k, ms) => { for (let e = t + ms; t < e; t += 16) f.push(fr(k), t); return f.idx; };
check(run('silence', 2000) === 0, 'silence moves nothing');
const i1 = run('voiced', 1500); check(i1 > 1 && i1 < 8, 'your voice moves it on at a speaking pace');
run('silence', 1500); check(f.idx - i1 <= 1, 'a pause holds it');
f.anchor(4, t - 100); check(f.idx >= 4 && f.idx <= 5, 'a heard word puts it right');
run('voiced', 9000); check(f.idx <= 17, 'it waits at a full stop for the next pause');
f.reset(3); check(f.idx === 3, 'a tap on a word starts from there');
if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
