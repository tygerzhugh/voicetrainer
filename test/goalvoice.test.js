// Goal voices: a clip of unknown words measures like the voice it was made with, and the comparison with a reading. node test/goalvoice.test.js
const G = require('../src/goalvoice.js'), D = require('../src/dsp.js'), S = require('../src/synth.js'), C = require('../src/coach.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const run = (x, fs) => { const it = G.measureSteps(x, fs); for (;;) { const r = it.next(); if (r.done) return r.value; } };
const PRON = D.pronIndex(require('../data/pron.json'));
const words = 'Please keep the green seeds in the tea. Lisa sees three bees in the tall trees. Kate baked a cake on a rainy day. They stayed late to paint the gate.'.split(' ');
const read = (pitch, res) => S.readText(44100, words, D.VOWELS, { pitch, res, bright: 60, rate: 0.95, vowelsOf: (w) => D.wordVowelSeq(w, PRON) }).x;

const hi = run(read(215, 100), 44100), lo = run(read(120, 0), 44100);
check(Math.abs(hi.pitch.mid - 215) < 20 && Math.abs(lo.pitch.mid - 120) < 14, `pitch comes back without knowing the words: ${hi.pitch.mid}, ${lo.pitch.mid} Hz`);
check(hi.res > 52 && lo.res < 48 && hi.res - lo.res > 12, `a bright voice reads brighter than a dark one: ${hi.res}, ${lo.res}`);
check(hi.pitch.p10 <= hi.pitch.p25 && hi.pitch.p25 <= hi.pitch.mid && hi.pitch.mid <= hi.pitch.p75 && hi.pitch.p75 <= hi.pitch.p90 && hi.voiced > 5, 'its range is in order and it has enough voice');
check(!G.doubts(hi).length, 'a clean clip raises no doubts: ' + G.doubts(hi).join(' '));
check(run(new Float32Array(44100 * 3), 44100).pitch === null, 'silence gives no goal voice');

const m = { pitch: { mid: 220, p10: 180, p25: 205, p75: 240, p90: 270 }, res: 66.2, resPm: 3, shaky: false, breath: 50, sibS: null, sibSh: null, voiced: 20 };
check(G.pitchGoal(m).join() === '205,240' && G.pitchGoal({ pitch: { mid: 200, p25: 199, p75: 201 } }).join() === '190,210', 'the pitch goal is where the voice sits half the time, never a sliver');
const rec = { title: 'T', cover: 100, seconds: 9, at: '', pitchMedian: 190, pitchP10: 170, pitchP90: 214, resonance: 64.1, breath: 41, sibS: 60, byWord: [] };
const by = Object.fromEntries(G.compare(rec, m).map(r => [r.key, r]));
check(G.gapText(by.pitch) === '30 Hz higher' && G.gapText(by.res) === 'about the same' && G.gapText(by.breath) === '9 airier', 'the gaps read plainly, and a small one is no gap');
check(G.gapText(by.melody) === '3 st more' && G.gapText(by.sibS) === 'not read in both', 'pitch movement compares in semitones, and a missing number is said: ' + G.gapText(by.melody));
check(G.doubts(Object.assign({}, m, { pitch: { p10: 90, p90: 300 } })).some(d => /Music/.test(d)) && G.doubts(Object.assign({}, m, { voiced: 2, res: null })).length === 2, 'music, too little voice and no resonance are pointed out');

const ctx = { rec, goal: 'fem', band: [200, 252], res: [52, 75], vowelName: (k) => k }, o = C.opening(Object.assign({ goalVoice: G.forCoach(rec, m) }, ctx));
check(o.includes('A VOICE THEY CHOSE AS A GOAL') && o.includes('Pitch: goal voice 220 Hz, them 190 Hz (goal voice is 30 Hz higher)'), 'the coach gets the comparison');
check(!C.opening(ctx).includes('A VOICE THEY CHOSE') && !/undefined|null|NaN/.test(o), 'no goal voice, no section');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
