# Voice session overlay

A small always-on-top card that shows your live pitch while you play or talk, and notices when a Deadlock match starts
and ends. It is a claude.ai Artifact installed as a desktop app (its `desktop` capability gives it the floating window
and file access). This is the first step: a test of whether the card, the microphone and the match log work together.

- `logwatch.js`: finds Deadlock's folder and turns its `console.log` into match events. Deadlock only writes that file
  when it is started with the `-condebug` launch option. A small PowerShell loop reads the new lines, and only the
  matching ones reach the page. Nothing in the game is changed.
- `session.js`: turns pitch readings into phrases. A phrase is judged by its median, because even a voice centred in the
  band is outside it for half of its moments.
- `index.html`: the page. `node overlay/build.js` inlines the two files above and `src/dsp.js` into `dist/overlay.html`.

The microphone doesn't work in a transparent window, and hiding the window reloads the page, so the card is opaque and
is never hidden. Tests: `node test/overlay.test.js`.
