// The overlay's match log reader and phrase maths: node test/overlay.test.js
const L = require('../overlay/logwatch.js'), S = require('../overlay/session.js');
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const same = (a, b, msg) => check(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}`);

same(L.libraries('"0" { "path" "C:\\\\Program Files (x86)\\\\Steam" } "1" { "path"\t\t"D:\\\\Games" }'), ['C:\\Program Files (x86)\\Steam', 'D:\\Games'], 'Steam libraries');
same(L.steamPath('HKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    SteamPath    REG_SZ    c:/program files (x86)/steam\r\n'), 'c:\\program files (x86)\\steam', 'Steam path from the registry');
same(L.logFile(L.gameDir('D:\\Games\\')), 'D:\\Games\\steamapps\\common\\Deadlock\\game\\citadel\\console.log', 'log path');
check(L.followScript("C:\\it's\\console.log").includes("'C:\\it''s\\console.log'") && !L.followScript('x').includes('"'), 'path is quoted, and no double quotes in the script');

const play = (text) => { const ev = [], w = new L.MatchWatch((e) => ev.push(e)); for (const c of text.match(/[\s\S]{1,7}/g)) w.chunk(c); return ev; };
const G = (n, id) => `L 12/30 20:00:00 [Client] ChangeGameState: ${n} (${id})\r\n`, map = (m) => `L [Client] Map: "${m}"\r\n`;
same(play('VS age 3\nVS live\n' + map('dl_midtown') + G('MatchIntro', 4) + G('GameInProgress', 7) + G('PostGame', 6) + 'L [Client] Disconnecting from server: X\n'), ['live', 'start', 'end'], 'a whole match');
same(play('VS age 3\nVS live\n' + map('dl_hideout') + G('GameInProgress', 7) + G('PostGame', 6)), ['live'], 'the hideout is not a match');
same(play('VS age 3\n' + map('dl_midtown') + G('GameInProgress', 7) + 'VS live\n' + G('PostGame', 6)), ['live', 'start', 'end'], 'opened during a match');
same(play('VS age 9000\n' + G('GameInProgress', 7) + 'VS live\n'), ['live'], "yesterday's log is ignored");
same(play('VS live\n' + G('GameInProgress', 7) + 'L LoopMode: menu\n'), ['live', 'start', 'left'], 'leaving early');
same(play('VS live\nVS missing\nVS new\n' + G('GameInProgress', 7)), ['live', 'missing', 'newlog', 'start'], 'the game starts later');

const p = new S.Phrases(1 / 60); let t = 0;
const say = (sec, f) => { for (let i = 0; i < sec * 60; i++) p.push(t += 1 / 60, typeof f === 'function' ? f(i) : f); };
say(1.5, (i) => 220 + 60 * Math.sin(i / 5)); check(S.place(p.live()) === 'in', 'a lively phrase centred in the band reads as in');
say(0.3, 0); say(0.5, 221); say(1, 0); say(0.1, 300); say(1, 0); say(1, 180); say(3, 0);
check(p.live() === 0, 'quiet after two seconds');
const s = p.summary(); check(s.phrases === 2 && Math.abs(s.high - 220) < 6 && s.low === 180 && s.inBand === 0.5, `short pauses join, blips are dropped: ${JSON.stringify(s)}`);
if (fails) { console.log(fails + ' failed'); process.exit(1); }
