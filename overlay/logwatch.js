/* Deadlock's console.log -> match events. Pure functions, no DOM: runs in the page and in Node (tests). */
(function (root) {
  'use strict';
  const TAIL = 4000000; // bytes read back at the start, to learn whether a match is already on
  const STALE_S = 120;  // a log untouched for longer belongs to an earlier run of the game
  const WANTED = 'ChangeGameState:|\\[Client\\] Map:|LoopMode: *menu|Disconnecting from server';

  // Steam's libraryfolders.vdf lists each library as  "path"  "D:\\SteamLibrary"
  function libraries(vdf) {
    return [...String(vdf).matchAll(/"path"\s+"([^"]+)"/g)].map((m) => m[1].replace(/\\\\/g, '\\'));
  }
  function steamPath(regOut) {
    const m = /SteamPath\s+REG_SZ\s+(.+)/.exec(String(regOut));
    return m ? m[1].trim().replace(/\//g, '\\') : null;
  }
  const gameDir = (library) => library.replace(/[\\/]+$/, '') + '\\steamapps\\common\\Deadlock';
  const logFile = (dir) => dir.replace(/[\\/]+$/, '') + '\\game\\citadel\\console.log';

  // A PowerShell loop that follows the log like `tail -f`. It opens the file for reading only and lets the game keep
  // writing, starts again when the game replaces the file, and prints only the lines we use. No double quotes inside,
  // so it passes through Windows argument quoting unchanged.
  function followScript(path) {
    return [
      `$p='${path.replace(/['‘’‚‛]/g, '$&$&')}';$pos=-1;$rest='';$live=$false;$miss=$false;$f=$null`,
      'function Say($s){[Console]::Out.WriteLine($s);[Console]::Out.Flush()}',
      'while($true){if(Test-Path -LiteralPath $p){if($miss){$miss=$false;Say \'VS new\'};try{',
      "$f=[IO.File]::Open($p,'Open','Read','ReadWrite,Delete');$len=$f.Length",
      `if($pos -lt 0){$pos=[Math]::Max(0,$len-${TAIL});Say('VS age '+[int]((Get-Date)-(Get-Item -LiteralPath $p).LastWriteTime).TotalSeconds)}`,
      "if($len -lt $pos){$pos=0;$rest='';Say 'VS new'}",
      'if($len -gt $pos){$f.Position=$pos;$b=New-Object byte[] ($len-$pos);$n=$f.Read($b,0,$b.Length);$pos+=$n;$t=$rest+[Text.Encoding]::UTF8.GetString($b,0,$n);$i=$t.LastIndexOf([char]10)',
      `if($i -ge 0){$rest=$t.Substring($i+1);foreach($l in $t.Substring(0,$i).Split([char]10)){if($l -match '${WANTED}'){Say('L '+$l.Trim())}}}else{$rest=$t}}`,
      "if(-not $live){$live=$true;Say 'VS live'}",
      "}catch{}finally{if($f){$f.Dispose();$f=$null}}}elseif(-not $miss){$miss=$true;$pos=0;$rest='';if(-not $live){$live=$true;Say 'VS live'};Say 'VS missing'}",
      'Start-Sleep -Milliseconds 500}',
    ].join('\n');
  }

  // Feed it the loop's output lines; it calls on(event) with 'live', 'missing', 'newlog', 'start', 'end' or 'left'.
  // Lines from before 'live' only set where things stand. The practice area (dl_hideout) also changes game state, so
  // nothing there counts as a match.
  class MatchWatch {
    constructor(on) { this.on = on; this.live = false; this.inMatch = false; this.hideout = false; this.stale = false; this.part = ''; }
    chunk(text) { // stdout arrives in pieces that needn't end at a line
      const a = (this.part + text).split(/\r?\n/); this.part = a.pop();
      for (const l of a) this.line(l);
    }
    say(ev) { if (this.live) this.on(ev); }
    line(l) {
      let m;
      if ((m = /^VS age (-?\d+)/.exec(l))) { this.stale = +m[1] > STALE_S; return; }
      if (/^VS live/.test(l)) { if (this.stale) this.inMatch = this.hideout = false; this.live = true; this.on('live'); if (this.inMatch) this.on('start'); return; }
      if (/^VS missing/.test(l)) { this.inMatch = this.hideout = false; this.say('missing'); return; }
      if (/^VS new/.test(l)) { this.inMatch = this.hideout = false; this.say('newlog'); return; }
      if (!/^L /.test(l)) return;
      if ((m = /\[Client\] Map:\s+"([^"]*)"/.exec(l))) { this.hideout = m[1].toLowerCase() === 'dl_hideout'; if (this.hideout) this.leave(); return; }
      if ((m = /ChangeGameState:\s+(\w+)\s+\((\d+)\)/.exec(l))) {
        if (this.hideout) return;
        const name = m[1].toLowerCase(), id = +m[2];
        if (name === 'gameinprogress' || name === 'inprogress' || id === 7) { if (!this.inMatch) { this.inMatch = true; this.say('start'); } }
        else if (name === 'postgame' || id === 6) { if (this.inMatch) { this.inMatch = false; this.say('end'); } }
        return;
      }
      if (/LoopMode:\s*menu/.test(l) || (/Disconnecting from server/.test(l) && !/LOOPDEACTIVATE/.test(l))) this.leave();
    }
    leave() { if (this.inMatch) { this.inMatch = false; this.say('left'); } }
  }

  const api = { libraries, steamPath, gameDir, logFile, followScript, MatchWatch };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VSLOG = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
