// Turning a recording into words, without the model: the mel bands, where a long recording is cut, and reading the
// model's answer. node test/transcribe.test.js
const T = require('../src/transcribe.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };

const tone = (s, hz) => Float32Array.from({ length: s * T.FS }, (_, i) => 0.3 * Math.sin(2 * Math.PI * hz * i / T.FS));
const x = new Float32Array(2 * T.FS); x.set(tone(1, 440), 0); x.set(tone(1, 3000), T.FS);
const f = T.features(x), row = (b) => f.data.subarray(b * f.n, (b + 1) * f.n), avg = (a) => a.reduce((p, q) => p + q, 0) / a.length;
check(f.n === 201 && f.data.length === 80 * 201, 'a frame every 10 ms, 80 bands');
const rise = Array.from({ length: 80 }, (_, b) => avg(row(b).slice(110, 190)) - avg(row(b).slice(10, 90)));
const hiBand = rise.indexOf(Math.max(...rise)), loBand = rise.indexOf(Math.min(...rise));
check(loBand > 8 && loBand < 16 && hiBand > 45 && hiBand < 60, `a 440 Hz and a 3000 Hz tone land in their bands: ${loBand}, ${hiBand}`);
check(Math.abs(avg(row(20))) < 1e-3, 'each band is evened out');

const long = tone(60, 200); for (let i = 20 * T.FS; i < 20.4 * T.FS; i++) long[i] = 0;
const cuts = T.parts(long);
check(cuts[0][1] > 20 * T.FS && cuts[0][1] < 20.4 * T.FS, 'a long recording is cut in its pause');
check(cuts[0][0] === 0 && cuts.at(-1)[1] === long.length && cuts.every((c, i) => c[1] - c[0] <= 24 * T.FS && (!i || c[0] === cuts[i - 1][1])), 'nothing is left out, and no part is too long');
check(T.parts(tone(3, 200)).length === 1, 'a short one is one part');

const tokens = T.readTokens('<unk> 0\n\u2581he 1\nll 2\no 3\n, 4\n\u2581you 5\n\u2581\' 6\n<blk> 7\n'), V = 8;
check(tokens[1] === ' he' && tokens.length === 7, 'the token list reads, with the blank left out');
const path = [7, 1, 1, 2, 7, 3, 4, 7, 7, 5, 5, 7], lp = new Float32Array(path.length * V).fill(-9);
path.forEach((k, t) => { lp[t * V + k] = t === 5 ? Math.log(0.4) : Math.log(0.95); });
const w = T.words(lp, path.length, V, tokens, 10);
check(w.map(q => q.text).join(' ') === 'hello, you', 'pieces join into words, repeats and blanks drop: ' + w.map(q => q.text).join(' '));
check(Math.abs(w[0].a - 10.08) < 1e-6 && Math.abs(w[0].b - 10.48) < 1e-6 && Math.abs(w[1].b - 10.88) < 1e-6, 'words get their times, and a comma adds none');
check(Math.abs(w[0].sure - 0.4) < 1e-3 && w[1].sure > 0.9, 'a word is as sure as its least sure piece');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
