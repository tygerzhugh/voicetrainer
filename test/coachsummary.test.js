// The Claude coach's summary of a reading: right counts, gaps named instead of passed off as readings, and replies read safely. node test/coachsummary.test.js
const C = require('../src/coach.js'), D = require('../src/dsp.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };

// [word, pitch, resonance, sibilant, rough]
const rec = {
  id: 'r2', at: '2026-12-26T10:00:00.000Z', title: 'The Rainbow', cover: 82, seconds: 14, pitchMedian: 210, pitchP10: 180, pitchP90: 245,
  resonance: 56.4, resPm: 4, breath: 41, sibS: 60, sibSh: null, reach: 7, miss: [3], skip: [4], bw: [40, 44, null, 30, null, 52, 38, 41, null],
  byWord: [['When', 190, 51.2, null], ['the', 205, null, null], ['sunlight,', 215, 58, 61], ['strikes', 220, 70, null], ['raindrops', null, null, null],
    ['in', 252, 49, null, 1], ['air', 420, 63, null], ['they', 260, 60, null], ['act', null, null, null]],
  vmap: { i: [300, 2700, 3300, 61, 20, ['see']], E: [600, 2100, 2900, 48.6, 12, ['when']] },
};
const old = { id: 'r1', at: '2026-12-25T10:00:00.000Z', pitchMedian: 196, resonance: 50, breath: 47 };
const ctx = { rec, goal: 'fem', band: [200, 252], res: [52, 75], spots: [{ a: 0, b: 2 }], history: [old], vowelName: (k) => k + '!', why: () => 'short linking word',
  exercises: [{ id: 'v-i', name: 'ee' }, { id: 'c-slide', name: 'Slide' }], notes: 'Think of a small, bright space.', lastAdvice: 'Try a smile on "when".' };

const rows = C.wordRows(rec, ctx.why);
check(rows[3].gone === 'possibly skipped' && rows[3].pitch === undefined, 'a possibly skipped word gives no numbers, though its neighbours left some on it');
check(rows[4].gone === 'no voice heard' && rows[8].gone === 'not reached', 'silent and unreached words are named');
check(rows[6].slip && !rows[5].slip, 'a word an octave up (420 Hz against 210) is marked as a possible slip');
check(rows[2].word === 'sunlight', 'punctuation is dropped from words');
const share = C.bandShare(rows, ctx.band);
check(share.words === 5 && share.below === 20 && share.inside === 60 && share.above === 20, 'band share counts the edges as in and leaves the slip out: ' + JSON.stringify(share));
check(C.bandShare([], ctx.band) === null, 'no words, no band share');

const s = C.summary(ctx);
check(s.includes('When | 190 Hz | res 51 | breath 40'), 'a word line has pitch, resonance and breathiness');
check(s.includes('the | 205 Hz | no res | breath 44 | short linking word'), 'a word with no resonance says why');
check(/in \| 252 Hz \| res 49 .*resonance rough/.test(s) && /air \| 420 Hz .*pitch unsure/.test(s), 'rough and unsure readings are labelled');
check(s.indexOf('E!: 49') < s.indexOf('i!: 61') && s.includes('(in when)'), 'vowels come lowest first with their words');
check(s.includes('"When the sunlight"'), 'the stretch to work on is quoted');
check(s.includes('2026-12-25: pitch 196 Hz, resonance 50, breathiness 47'), 'earlier readings are there to compare');
check(s.includes('Resonance: 56 plus or minus 4') && !/undefined|NaN|null/.test(s), 'nothing prints as undefined, NaN or null');

const bareRec = { id: 'x', at: '2026-12-26', title: 'Old', cover: 100, seconds: 9, pitchMedian: null, resonance: null, breath: null };
const thin = C.summary({ ...ctx, rec: bareRec, history: [], spots: [{ a: 0, b: 3 }] });
check(!/undefined|NaN|null/.test(thin) && thin.includes('Pitch: not read') && thin.includes('could not be read') && !thin.includes('WORD BY WORD'), 'an old reading with no words still makes a clean summary');

const o = C.opening(ctx);
check(o.includes('Think of a small, bright space.') && o.includes('Try a smile on "when".') && o.includes('v-i: ee'), 'the opening carries notes, earlier advice and exercises');
check(C.opening({ ...ctx, notes: 'n'.repeat(5000), lastAdvice: '' }).split('n'.repeat(C.NOTES_MAX + 1)).length === 1, 'long notes are cut');
check(!C.opening({ ...ctx, lastAdvice: '' }).includes('YOUR ADVICE AFTER'), 'no earlier advice, no empty section');
const m = C.messages(ctx, [{ role: 'assistant', text: 'Hi' }, { role: 'user', text: 'Why?' }]);
check(m.length === 3 && m[0].role === 'user' && m[1].content === 'Hi' && m[2].role === 'user', 'the chat follows the opening and ends on the person');

const ids = ['v-i', 'c-slide'], R = (t) => C.readReply(t, ids);
check(R('Nice.\n\n[[exercise:v-i]]').text === 'Nice.' && R('Nice.\n\n[[exercise:v-i]]').exercise === 'v-i', 'an exercise marker becomes an exercise');
check(R('Go [[exercise:made-up]]').exercise === null && R('Go [[exercise:made-up]]').text === 'Go', 'an exercise the app lacks is dropped');
check(['[', '[[', '[[exer', '[[exercise:v-i', '[[exercise:v-i]'].every(t => R('Nice. ' + t).text === 'Nice.'), 'a half-written marker never shows');
check(R('Say [ah] twice.').text === 'Say [ah] twice.', 'ordinary brackets stay');

const wr = D.wordReport([{ i: 0, f0: 200, br: 40 }, { i: 0, f0: 200, br: 50 }, { i: 0, f0: 200, br: 44 }, { i: 1, f0: 200, br: 40 }, { i: 1, f0: 200 }], 2);
check(wr[0].b === 44 && wr[1].b === null, 'each word gets its middle breathiness, or none from too few moments');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
