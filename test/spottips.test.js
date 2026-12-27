// The quick reset for a snippet: which word it picks and what it says about it. node test/spottips.test.js
const T = require('../src/spottips.js'), D = require('../src/dsp.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const PRON = D.pronIndex(require('../data/pron.json')), vowels = (w) => D.wordVowels(w, PRON).keys;
const no = { r: 0, p: 0 }, run = (o) => T.reset(Object.assign({ goal: 'fem', band: [200, 252], vowels }, o));
const all = (t) => [t.hint, ...t.steps, ...t.notes].join(' ');

const res = run({ words: ['the', 'pot', 'of', 'gold.'], gaps: [no, { r: 3, p: 0 }, no, { r: 12, p: 0 }], why: 'resonance' });
check(res.word === 'gold' && /pot of gold"/.test(all(res)), 'it starts with the word furthest off, and runs in from the words before');
check(/Whisper/.test(res.steps[0]) && !/Hum/.test(all(res)), 'a resonance drop starts in a whisper and leaves pitch alone');
check(res.notes.some(n => /air/.test(n)) && res.notes.some(n => /tongue back/.test(n)), 'a drop on a last word with a back vowel gets both notes');

const pit = run({ words: ['Please', 'keep', 'the', 'green', 'seeds'], gaps: [{ r: 9, p: 10 }, no, no, no, no], why: 'pitch' });
check(/between 200 and 252 Hz/.test(pit.steps[0]) && !/Whisper/.test(all(pit)) && /first word/.test(all(pit)) && pit.notes.length === 1, 'a pitch drop starts on a note in the goal');
check(run({ words: ['seeds', 'in', 'the', 'tea'], gaps: [no, { r: 0, p: 9 }, { r: 0, p: 8 }, { r: 0, p: 8 }], why: 'pitch' }).word === 'tea', 'a little word gives way to a real one that is nearly as far off');
const both = run({ words: ['green', 'tea', 'today'], gaps: [no, { r: 5, p: 5 }, no], why: 'both' });
check(/Whisper/.test(both.steps[0]) && /Hum/.test(both.steps[1]) && /note and in that shape/.test(both.steps[2]), 'both off gives both, in order');
const none = run({ words: ['a', 'b'], gaps: [no, no], why: 'both' });
check(none.word === null && none.steps.length === 4 && !/null|undefined/.test(all(none)), 'with no numbers it still gives a plain reset');
const masc = run({ goal: 'masc', band: [90, 130], words: ['green', 'seeds'], gaps: [no, { r: 8, p: 0 }], why: 'resonance' });
check(/big and dark/.test(all(masc)) && /tongue forward/.test(all(masc)) && !/bright\./.test(masc.hint), 'the other goal gets the other direction');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
