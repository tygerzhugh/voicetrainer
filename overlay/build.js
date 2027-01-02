// Inlines the overlay's scripts and the shared analysis (src/dsp.js) into dist/overlay.html and dist/voice-session.html.
const fs = require('fs'), path = require('path');
const at = (...p) => path.join(__dirname, ...p), read = (f) => fs.readFileSync(f, 'utf8').replace(/<\/script/gi, '<\\/script');
const notice = '/*\n' + fs.readFileSync(at('..', 'LICENSE'), 'utf8').trim() + '\n*/\n';
fs.mkdirSync(at('..', 'dist'), { recursive: true });
// the word graphs' own rules, from the start of their block in the shared stylesheet
const css = fs.readFileSync(at('..', 'src', 'style.css'), 'utf8'), pgcss = css.slice(css.indexOf('.pg { display: grid')).split('\n').filter((l) => /^\.pg[ -]/.test(l)).join('\n');
for (const [from, to] of [['index.html', 'overlay.html'], ['voice-session.html', 'voice-session.html']]) {
  let page = fs.readFileSync(at(from), 'utf8');
  for (const [mark, text] of [['/*DSP*/', notice + read(at('..', 'src', 'dsp.js'))], ['/*LOGWATCH*/', read(at('logwatch.js'))], ['/*SESSION*/', read(at('session.js'))], ['/*CLIPCOACH*/', read(at('clipcoach.js'))], ['/*CLIPUI*/', read(at('clip-ui.js'))], ['/*PGCSS*/', pgcss],
    ['/*PRON*/', read(at('..', 'data', 'pron.json'))], ...['coach', 'clipstore', 'passage', 'passage-ui', 'asr'].map((f) => [`/*SRC ${f}*/`, read(at('..', 'src', f + '.js'))])]) page = page.split(mark).join(text);
  fs.writeFileSync(at('..', 'dist', to), page);
  console.log('built', to, page.length, 'bytes');
}
