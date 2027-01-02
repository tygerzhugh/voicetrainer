// "Your reading, word by word": gaps stay gaps, the best moments are really on the goal, a picked part's numbers. node test/passage.test.js
const P = require('../src/passage.js'), C = require('../src/coach.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const goals = { goal: 'fem', pitch: [200, 252], res: [52, 75], breath: [40, 63] }, L = P.lanes(goals), lane = (k, ls = L) => ls.find(l => l.key === k);

check(lane('pitch').on(200) && lane('pitch').on(270) && !lane('pitch').on(199), 'above the band still counts for a feminine pitch goal, below does not');
check(lane('breath').on(63) && !lane('breath').on(64) && !lane('breath').on(39), 'breathiness has to be inside its zone');
const M = P.lanes({ goal: 'masc', pitch: [85, 155], res: [28, 45], breath: [32, 55] });
check(lane('pitch', M).on(80) && !lane('pitch', M).on(170) && lane('res', M).on(20) && !lane('res', M).on(60), 'a masculine goal counts the other way');
check(L.concat(M).every(l => l.at(l.band[0]) > 0.05 && l.at(l.band[1]) < 0.95 && l.at(1e4) === 1 && l.at(1) >= 0), 'every goal zone fits inside its graph, and odd values stay on it');

const w = (t, p, r, s, rough) => [t, p, r, s == null ? null : s].concat(rough ? [1] : []);
const rec = { pitchMedian: 210, skip: [9], reach: 12, bw: [50, 45, 41, 44, 30, null, 42, 48, 50, 40, 44, 45, 44, null],
  byWord: [w('She', 215, 60, 64), w('sells', 220, 58, 70), w('bright', 230, 66), w('shells,', 210, 57, 60),
    w('down', 160, 40), w('by', 170, 45), w('the', 165, null), w('shore.', 172, 44),
    w('Then', 430, 60), w('home', null, null), w('we', 240, 70), w('go.', 205, 55), w('Bye', 200, 52), w('now.', 220, 60)] };
const rows = P.rowsOf(rec);
check(rows[0].text === 'She' && rows[3].text === 'shells,' && rows[3].word === 'shells' && rows[0].hiss === 64, 'words keep their punctuation for reading, and their hiss');
check(P.rowsOf({ byWord: [w('Kate', 210, 60, 40), w('shell', 210, 60, 40)] }).map(r => r.hiss).join() === ',40', 'a "t" or "k" is not shown as an s');
check(P.valueOf(rows[8], 'pitch') === null && P.valueOf(rows[8], 'res') === 60, 'a likely octave slip is a gap in pitch only');
check(P.valueOf(rows[9], 'breath') === null && P.valueOf(rows[13], 'pitch') === null, 'skipped and unreached words have no marks');

const best = P.bestSpots(rows, L);
check(best.length === 1 && best[0].a === 0 && best[0].b === 3 && best[0].on === 8 && best[0].of === 8, 'the on-goal phrase is the best moment: ' + JSON.stringify(best));
check(P.bestSpots(rows, L, [{ a: 2, b: 4 }]).length === 0, 'a best moment never overlaps a spot to work on');
check(P.bestSpots(rows.slice(4, 8).map((r, i) => Object.assign({}, r, { i })), L).length === 0, 'nothing on the goal, no best moment made up');
const quiet = P.rowsOf({ pitchMedian: 210, byWord: [w('a', 210, null), w('b', 215, null), w('c', 220, 60), w('d', 210, null)] });
check(P.bestSpots(quiet, L).length === 0, 'one resonance reading is too few to call a stretch good');
const many = P.rowsOf({ pitchMedian: 220, byWord: Array.from({ length: 60 }, (_, i) => w('la' + (i % 6 === 5 ? '.' : ''), 220, 60)) }), mb = P.bestSpots(many, L);
check(mb.length === 3 && mb.every((s, i) => mb.every((t, j) => i === j || s.b < t.a || t.b < s.a)), 'at most three, none overlapping');

const st = P.partStats(rows, L, 0, 3);
check(st.pitch === 218 && st.res === 59 && st.hiss === 64 && st.breath === 45, 'a part gives the middle of each lane: ' + JSON.stringify(st));
check(P.partStats(rows, L, 9, 9).pitch === null, 'a skipped word has no numbers');
check(P.quote(rows, 0, 3) === 'She sells bright shells', 'a quote drops the punctuation at its ends');

check(C.partAsk(1, 3, 'x y z') === 'Coach me on just this part: "x y z" (words 2 to 4).' && C.partAsk(4, 4, 'x').includes('(word 5)'), 'asking about a part names its words');
check(C.wordLine(rows[0]).startsWith('1. She | 215 Hz') && C.wordLine(rows[0]).includes('hiss 64'), 'the coach sees the same word numbers, and hiss');
const m = C.messages({ rec: Object.assign({ title: 'T', cover: 100, seconds: 5, at: '' }, rec), goal: 'fem', band: [200, 252], res: [52, 75], vowelName: (k) => k }, [{ role: 'user', text: 'Part?' }, { role: 'assistant', text: 'A' }]);
check(m.length === 2 && m[0].content.endsWith('----------\nPart?') && m[1].role === 'assistant', 'a part asked about first joins the opening message');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
