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

## Voice session

`voice-session.html` is the usable version for DnD nights and calls, started and stopped by hand: live pitch and
resonance, a pause for character voices (button or Alt+Shift+V), text nudges about pitch, resonance or both
(after 4 or 8 seconds of drifting speech, at most every 45 seconds or 3 minutes), a live graph of the last minute, and a report with replayable clips. It asks for no file access. A session is saved in the
page's own database every 10 seconds, so it survives a reload. Only up to eight short clips are ever stored, and the ones
not kept are deleted when the report is closed. The session rules are in `session.js`.
