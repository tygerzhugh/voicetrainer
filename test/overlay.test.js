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

const mk = (focus) => { const x = new S.Session(1 / 60, { focus }); let c = 0; const got = [], nud = [];
  return { x, got, nud, say(sec, o) { for (let i = 0; i < sec * 60; i++) { c += 1 / 60; const p = x.push(c, o || {}); if (p) got.push(p); const n = x.nudge(c); if (n) nud.push([Math.round(c), n]); } } }; };
let q = mk('pitch'); for (let i = 0; i < 4; i++) { q.say(3, { f0: 220, res: 60 }); q.say(1); }
check(!q.nud.length, 'no nudge while in the zone');
for (let i = 0; i < 12; i++) { q.say(3, { f0: 180, res: 60 }); q.say(1); }
check(q.nud.length === 1 && q.nud[0][1] === 'low', `one nudge, then quiet: ${JSON.stringify(q.nud)}`);
q.say(150); for (let i = 0; i < 4; i++) { q.say(3, { f0: 180 }); q.say(1); }
check(q.nud.length === 2, 'a second nudge after the rest');
q = mk('pitch'); q.say(12, { f0: 330 }); q.say(1); check(!q.nud.length && q.got.length === 2 && q.got[0].shout, 'shouting is not counted, and long speech is split');
q = mk('resonance'); q.say(9, { f0: 220, res: 40 }); check(q.nud.length === 1 && q.nud[0][1] === 'dark', 'a resonance nudge');
q = mk('off'); q.say(20, { f0: 150, res: 30 }); check(!q.nud.length, 'nudges can be off');
q = mk('both'); q.x.pace = S.PACES.often; for (let i = 0; i < 40; i++) { q.say(3, { f0: 180, res: 40 }); q.say(1); }
check(q.nud.length >= 3 && q.nud[0][1] === 'low' && q.nud[1][1] === 'dark' && q.nud[2][1] === 'low' && q.nud[1][0] - q.nud[0][0] >= 45, `both take turns: ${JSON.stringify(q.nud)}`);
q = mk('both'); q.say(9, { f0: 220, res: 40 }); check(q.nud.length === 1 && q.nud[0][1] === 'dark', 'dark resonance alone still nudges when both are watched');
const tr = new S.Trace(5); for (let i = 1; i < 600; i++) tr.push(i / 60, { f0: 210, res: i % 6 ? null : 60, breath: 30, db: -20 }); tr.gap(10); tr.gap(10.1);
check(tr.pts.length <= 52 && tr.pts[5].f0 === 210 && tr.pts[5].res === 60 && tr.pts.filter((z) => z.f0 === undefined).length === 1, 'graph points: ' + tr.pts.length);
const P = (f0, res, o = {}) => ({ a: 0, b: 3, f0, voiced: 2, inb: f0 >= 200 ? 0.6 : 0.1, res, ...o }), k = new S.Picks('pitch', [], [], 2); let grabs = 0;
for (const z of [P(180, 60), P(222, 65), P(205, 50), P(226, 70), P(160, 60), P(226, 70, { clip: true }), P(330, 60, { shout: true }), P(226, 70, { voiced: 0.4 }), P(190, 60)]) k.offer(z, () => ++grabs);
same([k.best.map((z) => z.p.f0), k.weak.map((z) => z.p.f0), grabs], [[226, 222], [160, 180], 5], 'best and weak picks, sound only taken when needed');
check(S.bestScore(P(180, 60)) !== null && S.bestScore(P(180, 90)) < S.bestScore(P(201, 30)), 'a low night still gets a best clip, but the band wins');
check(S.weakScore(P(222, 60), 'pitch') === null && S.weakKind(P(222, 40), 'pitch') === 'dark', 'a good phrase is never a place to improve');
const only = (...ps) => { const z = new S.Picks('both'); ps.forEach((x, i) => z.offer({ ...x, a: i * 10, b: i * 10 + 3 }, () => ({ id: i }))); return [z, S.separate(z.best, z.weak)]; };
let [raw, sep] = only(P(226, 49), P(205, 60, { inb: 0 }));
check(raw.best[0].p.a === raw.weak[0].p.a && sep.best[0].p.a === 0 && !sep.weak.length, 'the best clip is never also the place to improve');
[raw, sep] = only(P(180, 45), P(190, 48), P(170, 40)); const ids = [...sep.best, ...sep.weak].map((z) => z.p.a);
check(sep.best.length === 1 && sep.weak.length === 2 && new Set(ids).size === ids.length, `a short low session shows each phrase once: ${ids}`);
const why = (focus, n, o) => S.whyQuiet({ focus, phrases: Array.from({ length: n }, () => P(o[0], o[1])) });
check(/switched off/.test(why('off', 9, [170, 40])) && /too little/.test(why('both', 1, [170, 40])) && /did drift/.test(why('both', 5, [170, 60])) && /stayed close/.test(why('pitch', 5, [220, 40])), 'a session without nudges says why');
if (fails) { console.log(fails + ' failed'); process.exit(1); }
