// Windows の上で、できた EXE を実際に動かして確かめる（.github/workflows/windows.yml から使う）
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const exe = resolve(process.argv[2]), OFF = '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"';
mkdirSync('shots', { recursive: true });
const ps = (s) => execFileSync('powershell', ['-NoProfile', '-Command', s]).toString().trim();
const notes = [], note = (s) => { notes.push(s); console.log(s); };
const must = (ok, s) => { if (!ok) throw new Error(s); note(`OK ${s}`); };
const shot = (n) => ps(`Add-Type -A System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save("$pwd\\shots\\${n}.png")`);
/** 画面の写真の色の数。真っ黒や一色なら少ない */
const colors = (n) => +ps(`Add-Type -A System.Drawing; $i=[Drawing.Bitmap]::FromFile("$pwd\\shots\\${n}.png"); $s=@{}; for($x=120;$x -lt 1000;$x+=11){for($y=180;$y -lt 700;$y+=11){$c=$i.GetPixel($x,$y); $s["$($c.R -shr 3),$($c.G -shr 3),$($c.B -shr 3)"]=1}}; $s.Count`);
let port = 9300;
async function open(data, args = '', file = exe, from = 'http://127.0.0.1:1/') {
  const p = spawn(file, [], { env: { ...process.env, LOCALAPPDATA: data, FIVE_ODYSSEY_UPDATE: from, FIVE_ODYSSEY_ARGS: `--remote-debugging-port=${++port} ${args}` } }), at = Date.now(); let log = ''; for (const o of [p.stdout, p.stderr]) o.on('data', (d) => { log += d; });
  const done = new Promise((r) => p.on('exit', (c) => r(c)));
  for (;;) {
    try {
      const b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 5000 }), page = b.contexts()[0].pages()[0];
      await page.waitForSelector('.title', { timeout: 30000 }); note(`タイトルまで ${((Date.now() - at) / 1000).toFixed(1)}秒`);
      return { p, page, done, close: async () => { ps(`(Get-Process -Id ${p.pid}).CloseMainWindow()`); const c = await Promise.race([done, wait(15000, 'まだ動いている')]); must(c === 0, `閉じると終わる（${c}）`); await b.close().catch(() => {}); } };
    } catch (e) { if (Date.now() - at > 45000 || p.exitCode !== null) { why(p, log); shot('error'); throw e; } await wait(500); }
  }
}
/** うまくいかないとき、窓と部品の様子を文字で出す */
const why = (p, log) => { let o = ''; for (const c of [`Get-Process | ? MainWindowTitle | % { "$($_.Name)|$($_.MainWindowTitle)|$($_.MainWindowHandle)" }`, `Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'" | % { "$($_.ProcessId) $($_.CommandLine)" } | select -First 2`]) try { o += ` ◆ ${ps(c).replace(/\s+/g, ' ').slice(0, 1500)}`; } catch (e) { o += e.message.slice(0, 200); } console.log(`::warning::exit=${p.exitCode} ${log.replace(/\s+/g, ' ').slice(0, 800)}${o}`); };
const dir = () => mkdtempSync(`${tmpdir()}\\five-`);
try {
  const a = dir();
  let g = await open(a, OFF);
  must(await g.page.evaluate(() => window.fiveExe === true && !navigator.serviceWorker.controller && location.host === 'five-odyssey.qoootonic.workers.dev'), 'ネットなしの初めての起動で、中のゲームが開く');
  must(!(await g.page.$('[data-nav=win]')), 'EXEの中ではダウンロードのボタンを出さない'); shot('offline');
  await g.page.click('[data-nav=cup]'); await g.page.click('[data-nav=back]').catch(() => {});
  await g.page.waitForSelector('.title'); await g.page.click('[data-nav=play]'); await g.page.click('[data-nav=go]'); await g.page.waitForSelector('.bug'); await wait(4000);
  const n = await g.page.evaluate(() => window.five.match.p.length); must(n === 10, '試合が始まる'); shot('match'); const kinds = colors('match'); must(kinds > 150, `窓に試合の絵が出ている（色 ${kinds} 種類）`);
  const size = () => ps(`Add-Type -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, int[] r);'; $r=New-Object int[] 4; [void][N.W]::GetWindowRect((Get-Process -Id ${g.p.pid}).MainWindowHandle,$r); $r -join ','`);
  const f11 = async () => { ps(`Add-Type -A System.Windows.Forms; (New-Object -ComObject WScript.Shell).AppActivate(${g.p.pid}) | Out-Null; Start-Sleep -m 300; [Windows.Forms.SendKeys]::SendWait('{F11}')`); await wait(800); };
  const s0 = size(); await f11(); const s1 = size(); shot('full'); await f11(); const s2 = size();
  must(s0 !== s1 && s1.startsWith('0,0,') && s0 === s2, `F11で全画面、もう一度で元の大きさ（${s0} → ${s1} → ${s2}）`);
  const two = spawn(exe, [], { env: { ...process.env, LOCALAPPDATA: a } }), code = await Promise.race([new Promise((r) => two.on('exit', r)), wait(10000, 'まだ動いている')]);
  must(code === 0, '二つ目を開くと、前の窓を出して終わる');
  await g.page.evaluate(() => { localStorage.setItem('five-check', '1'); }); await g.close();
  g = await open(a, OFF); must(await g.page.evaluate(() => localStorage.getItem('five-check') === '1'), '閉じて開き直しても記録が残る'); await g.close();
  g = await open(a); must(await g.page.evaluate(() => localStorage.getItem('five-check') === '1'), 'ネットにつないで開いても、同じ記録を使う');
  const js = await g.page.evaluate(() => document.querySelector('script[src]').src), pub = /assets\/index[^"]*\.js/.exec(await (await fetch('https://five-odyssey.qoootonic.workers.dev/')).text())[0];
  must(js.endsWith(pub), `ネットにつながるときは公開版が開く（${pub}）`); shot('online'); await wait(6000); await g.close();
  g = await open(a, OFF); must((await g.page.evaluate(() => document.querySelector('script[src]').src)).endsWith(pub), '一度つないだ後は、ネットなしでも前に開いた最新の版で動く'); await g.close();
  // 自動アップデート：後ろに1文字足した「新しい版」を、このパソコンの中から配る
  const sha = (b) => createHash('sha256').update(b).digest('hex'), now = readFileSync(exe), next = Buffer.concat([now, Buffer.from('\0')]); next.writeUInt16LE(1, now.length - 2); // zip の終わりの注釈として足す
  let said = sha(Buffer.from('ちがう')), asked = 0; const srv = createServer((q, s) => { if (q.url.endsWith('version.json')) s.end(JSON.stringify({ sha256: said })); else { asked++; s.end(next); } }); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); srv.unref();
  const from = `http://127.0.0.1:${srv.address().port}/`, u = dir(), mine = `${dir()}\\ファイブ (1).exe`; copyFileSync(exe, mine); const cur = () => (existsSync(mine) ? sha(readFileSync(mine)) : 'ない'), until = async (f) => { for (let i = 0; i < 60 && !f(); i++) await wait(250); return f(); };
  g = await open(u, OFF, mine, from); await until(() => asked > 0); await wait(1500); must(asked === 1 && cur() === sha(now) && !existsSync(`${mine}.new`), '中身が合わないファイルは取り込まない'); await g.close();
  said = sha(next); g = await open(u, OFF, mine, from); must(await until(() => cur() === said), '新しいEXEに自動で入れ替わる'); await wait(500); must(await g.page.evaluate(() => window.fiveUpdated === true), '入れ替わったことが画面に伝わる'); await g.close();
  asked = 0; g = await open(u, OFF, mine, from); await wait(7000); must(asked === 0 && cur() === said && !existsSync(`${mine}.old`) && !existsSync(`${u}\\FiveOdyssey\\old`), '新しいEXEで開き、同じ版は取り直さず、古いEXEも片付く'); await g.close();
  // 本物の公開版からも取り込めるか（いまのEXEは1文字足してあるので、公開版とは違う）
  const pub2 = JSON.parse(await (await fetch('https://five-odyssey.qoootonic.workers.dev/download/version.json')).text()).sha256;
  g = await open(u, '', mine, ''); must(await until(() => cur() === pub2), '公開版から取り込んで入れ替わる'); await g.close();
} catch (e) { console.log(`::error::${String(e.message).replace(/\n/g, ' ').slice(0, 600)}`); process.exitCode = 1; }
console.log(`::notice::${notes.join(' ／ ')}`);
process.exit();
