// Inlines the overlay's scripts and the shared analysis (src/dsp.js) into dist/overlay.html.
const fs = require('fs'), path = require('path');
const at = (...p) => path.join(__dirname, ...p), read = (f) => fs.readFileSync(f, 'utf8').replace(/<\/script/gi, '<\\/script');
let page = fs.readFileSync(at('index.html'), 'utf8');
const notice = '/*\n' + fs.readFileSync(at('..', 'LICENSE'), 'utf8').trim() + '\n*/\n';
for (const [mark, text] of [['/*DSP*/', notice + read(at('..', 'src', 'dsp.js'))], ['/*LOGWATCH*/', read(at('logwatch.js'))], ['/*SESSION*/', read(at('session.js'))]]) page = page.split(mark).join(text);
fs.mkdirSync(at('..', 'dist'), { recursive: true });
fs.writeFileSync(at('..', 'dist', 'overlay.html'), page);
console.log('built overlay', page.length, 'bytes');
