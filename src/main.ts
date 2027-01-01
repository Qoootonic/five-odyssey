import './ui/style.css';
import { storeOwn, loadOwn, within } from './audio/bank.ts';
import { applyOwn, countOwn, parseOwn, type OwnData } from './data/own.ts';
import { LEAGUES, TEAMS } from './data/teams.ts';
import licenses from './licenses.txt?raw';
import { sound } from './audio/audio.ts';
import { ACTIONS, Input, keyName, padName, type Action } from './input/input.ts';
import { Touch } from './input/touch.ts';
import { NetGame } from './net/game.ts';
import { DIRECT_GAP, RELAY_GAP } from './net/link.ts';
import { emblemSvg } from './ui/emblem.ts';
import { courtOf, loadLogos, HALL_NAME, WOOD_NAME } from './render/arena.ts';
import { loadBody } from './render/body.ts';
import { QualityCtl } from './render/quality.ts';
import { Recorder, ReplayPlayer, type Clip } from './render/replay.ts';
import { View } from './render/view.ts';
import { DEFAULT_POS, isTimeWord, saveSettings, settings, type SkillId } from './settings.ts';
import { MINS } from './net/opts.ts';
import { alive, day, finish, inPool, newComp, nextGame, POOLS, report, result, skip, type Best, type Comp, type CompKind, type PoolId } from './modes/comp.ts';
import { reportGame, type Club } from './modes/club.ts';
import { Drill, DRILLS, type Act, type DrillDef } from './modes/drill.ts';
import { dropComp, dropMid, loadComp, loadMid, packSaves, putSaves, readSaves, saveClub, saveComp, saveMid } from './save.ts';
import { DT, Match, overall, stat, teamPower } from './sim/match.ts';
import { emptyPad, type Pad } from './sim/pad.ts';
import type { RuleId } from './sim/rules.ts';
import type { Box, League, TeamData, TeamId } from './sim/types.ts';
import { ClubUI } from './ui/club.ts';
import { Digest } from './render/digest.ts';
import { bracketView, leaderView, schedule, standings } from './ui/comp.ts';
import { esc, giveFile, Nav, pickFile, readText } from './ui/dom.ts';
import { clockText, qName } from './sim/clock.ts';
import { Hud } from './ui/hud.ts';
import { autoKits, clash, kitsFor, kitSvg } from './ui/kit.ts';
import { Online, type NetStart } from './ui/online.ts';
import { layoutStage, stage } from './ui/stage.ts';

declare const __SW__: boolean;
const ui = new Nav(document.getElementById('ui')!), hud = new Hud(document.getElementById('hud')!), input = new Input(), touch = new Touch(document.getElementById('touch')!); input.touch = touch; ui.onAct = (k) => sound.play(k, 0.5);
layoutStage();
const btn = (id: string, n: string, cls = '', more = '') => `<button class="btn ${cls}" data-nav="${id}" ${more}><span>${n}</span></button>`;
const fail = (h: string, p: string) => ui.show(`<section class="screen over"><h2>${h}</h2><p>${p}</p></section>`, {});
let view: View;
try { view = new View(document.getElementById('view') as HTMLCanvasElement); } catch (e) { fail('3D表示を始められませんでした', 'ブラウザの設定で「ハードウェアアクセラレーション（WebGL）」を有効にしてから、開き直してください。'); throw e; }

const quality = new QualityCtl(view), rec = new Recorder(); let match: Match, live = false, paused = false, editing = false, acc = 0;
let net: NetGame | null = null, homeSide: TeamId = 0; // オンライン対戦の試合、ホームの側
/** 自分が操作する側。オンライン対戦で部屋に入った側だけ 1 になる */
const me = (): TeamId => net?.ls.me ?? 0;
/** 1人用の画面に出す名簿。自分用データがあれば本物の名前になる。オンライン対戦は、いつも TEAMS（似た名前）を使う */
let own: OwnData | null = null, roster = TEAMS;
async function useOwn(d: OwnData | null) { own = d; const l = d && settings.real ? applyOwn(TEAMS, d) : TEAMS; await loadLogos(l); roster = l; }
const team = (id: string) => roster.find((t) => t.id === id) ?? roster[0], any = () => roster[Math.floor(Math.random() * roster.length)];
interface Pick { me: string; you: string; min: number; rule: RuleId; host: 'me' | 'you'; kits: [0 | 1, 0 | 1] }
const PK = 'five-odyssey:pick', pick: Pick = { me: 'lal', you: 'bos', min: 1, rule: 'NBA', host: 'you', kits: [0, 0] };
try { Object.assign(pick, JSON.parse(localStorage.getItem(PK) ?? '{}')); } catch { /* 初期値で続行 */ }
if (!settings.longer) pick.min = 1;
if (!TEAMS.some((t) => t.id === pick.me)) pick.me = TEAMS[0].id; if (!TEAMS.some((t) => t.id === pick.you) || pick.you === pick.me) pick.you = TEAMS.find((t) => t.id !== pick.me)!.id;
const keep = () => { try { localStorage.setItem(PK, JSON.stringify(pick)); } catch { /* 保存なしで続行 */ } };
const host = () => team(pick.host === 'me' ? pick.me : pick.you);
/** ホーム側を優先して、色の離れた組み合わせを選ぶ */
function dressUp() { const h = pick.host === 'me', [a, b] = h ? autoKits(team(pick.me), team(pick.you)) : autoKits(team(pick.you), team(pick.me)); pick.kits = h ? [a, b] : [b, a]; }

// ───────── 画面 ─────────
/** 大会の試合。done は結果を大会に入れたか */
let game: { c: Comp; done: boolean; club?: Club } | null = null, drill: Drill | null = null;
function demo() {
  endNet(); game = drill = null; view.marks = []; live = paused = false; stopShow(); const a = any(); let b = any(); while (b === a || b.league !== a.league) b = any();
  match = new Match({ teams: [a, b], rules: a.league === 'NBA' ? 'NBA' : 'FIBA', minutes: 5, humans: [false, false], skill: 'normal', seed: (Math.random() * 1e9) | 0, kits: autoKits(a, b) }); view.attract = true; view.setMatch(match, a); hud.clear(); quality.settle();
}
/** Windows 版の中で動いているか */
const inExe = 'fiveExe' in window;
/** 開いたままの Windows 版で、公開版が新しくなっていたら、タイトル画面にいる間に読み直す */
let checked = Date.now();
async function refresh() {
  if (!inExe || Date.now() - checked < 10 * 60_000) return; checked = Date.now();
  try {
    const at = (s: string) => /assets\/index[^"]*\.js/.exec(s)?.[0], r = await fetch(`./?t=${Date.now()}`, { cache: 'no-store' }), now = r.ok ? at(await r.text()) : undefined;
    if (!now || now === at(document.querySelector<HTMLScriptElement>('script[src]')?.src ?? '') || sessionStorage.getItem('five-odyssey:reload') === now || !document.querySelector('.title')) return;
    sessionStorage.setItem('five-odyssey:reload', now); location.reload();
  } catch { /* つながらないときは、いまの版のまま */ }
}
addEventListener('five-updated', () => { if (document.querySelector('.title')) title(); });
setInterval(() => { if (document.querySelector('.title')) void refresh(); }, 60_000);
/** Windows 版をダウンロードする画面 */
function winView() {
  const pc = /Windows/.test(navigator.userAgent);
  ui.show(`<section class="screen over"><h2>Windows版</h2><div class="panel win"><p>パソコンに置いて、ダブルクリックで遊べるEXEファイルです。${pc ? '' : '<b>Windows 10・11のパソコンで開いてダウンロードしてください。</b>'}</p>
    <ul><li>約10MB。インストールはいりません</li><li>ネットにつないで開くと、自動で最新の版になります。つながらないときも、1人用は遊べます</li><li>F11キーで全画面になります</li><li>大会や経営の記録は、ブラウザ版とは別です。［設定］の控えで移せます</li><li>初めて開くときに青い画面で止められたら、「詳細情報」→「実行」を押します。作り手の証明書を付けていないためです</li></ul></div>
    <div class="row">${btn('back', 'もどる')}${btn('get', 'ダウンロード', 'primary')}</div></section>`, { back: title, get: () => { const a = document.createElement('a'); a.href = './download/FiveOdyssey.exe'; a.download = 'FiveOdyssey.exe'; document.body.append(a); a.click(); a.remove(); } }, title, 'get');
}
function title() {
  if (live || !match) demo(); online.leave(); void refresh();
  ui.show(`<section class="screen title"><h1 class="logo">FIVE<br>ODYSSEY<small>ファイブ・オデッセイ</small></h1><div class="menu">${btn('play', 'エキシビション', 'primary')}${btn('cup', 'トーナメント')}${btn('league', 'リーグ戦')}${btn('club', '経営')}${btn('drill', '練習')}${btn('net', 'オンライン対戦')}${btn('how', '遊び方')}${btn('config', '設定')}${__SW__ && !inExe ? btn('win', 'Windows版をダウンロード', 'wide') : ''}
    <span class="keys" ${input.device === 'touch' ? 'hidden' : ''}>矢印キー／スティックで選び、<kbd>${esc(keyName(input.bind.key.pass))}</kbd><kbd>${esc(padName(input.bind.pad.pass))}</kbd>で決定${inExe ? '　<kbd>F11</kbd>で全画面' : ''}</span>${'fiveUpdated' in window ? '<span class="upd">Windows版を新しくしました。次に開いたときから使われます</span>' : ''}</div></section>`, { play: setup, win: winView, cup: () => compMenu('cup'), league: () => compMenu('league'), club: () => club.menu(), drill: drillMenu, net: () => online.menu(), how: () => how(title), config: () => config(title) }, null, 'play');
}
const BARS: [string, (t: TeamData) => number][] = [['攻撃', (t) => mean(t, (p) => (stat(p, 'ins') + stat(p, 'mid') + stat(p, 'pas')) / 3)], ['3点', (t) => mean(t, (p) => stat(p, 'tri'))], ['守備', (t) => mean(t, (p) => (stat(p, 'def') + stat(p, 'stl') + stat(p, 'blk')) / 3)], ['リバウンド', (t) => mean(t, (p) => stat(p, 'reb'))], ['速さ', (t) => mean(t, (p) => stat(p, 'spd'))]];
const mean = (t: TeamData, f: (p: TeamData['players'][0]) => number) => t.players.slice(0, 8).reduce((s, p) => s + f(p), 0) / 8;
const crest = (t: TeamData) => (t.logo ? `<img class="crest" src="${esc(t.logo)}" alt="">` : emblemSvg(t));
const leagueName = (t: TeamData) => (t.league === 'NBA' ? `NBA ${t.conf}` : `${LEAGUES.find((l) => l[0] === t.league)![1]}${t.conf ? ` ${t.conf}` : ''}`);
/** 準備画面のチームの札とユニフォーム。押せないときは change・kitId を空にする */
const card = (side: 'me' | 'you', who: string, t: TeamData, kit: 0 | 1, change: string, kitId: string) => { const at = (id: string) => (id ? `data-nav="${id}"` : 'disabled'); return `<div class="tside s-${side}" style="--c:${t.c1}"><button class="tcard" ${at(change)}><small>${who}　${esc(leagueName(t))}</small><span class="in">${crest(t)}<span class="bars">${BARS.map(([n, f]) => `<span>${n}<i style="--v:${Math.max(6, (f(t) - 35) * 1.75)}%"></i></span>`).join('')}</span></span><strong>${esc(t.name)}</strong><em>総合 ${teamPower(t.players)}</em></button><button class="kitb" ${at(kitId)}>${kitSvg(kitsFor(t)[kit], t.players[0].no)}<span>${kit ? '2nd' : '1st'}</span></button></div>`; };
function setup() {
  const a = team(pick.me), b = team(pick.you), h: Record<string, () => void> = { back: title, go: () => { keep(); start(); } }, mixed = (a.league === 'NBA') !== (b.league === 'NBA');
  if (!mixed) pick.rule = a.league === 'NBA' ? 'NBA' : 'FIBA';
  const side = (id: 'me' | 'you', t: TeamData, i: 0 | 1) => {
    h[id] = () => pickTeam(id === 'me' ? 'あなたのチーム' : '相手チーム', t, pick[id === 'me' ? 'you' : 'me'], (n) => { const o = id === 'me' ? 'you' : 'me'; if (pick[o] === n.id) pick[o] = pick[id]; pick[id] = n.id; dressUp(); keep(); setup(); }, setup);
    h[`kit${i}`] = () => { pick.kits[i] = pick.kits[i] ? 0 : 1; const o = i ? 0 : 1, mine = kitsFor(t)[pick.kits[i]], other = kitsFor(team(i ? pick.me : pick.you)); if (clash(mine, other[pick.kits[o]]) && !clash(mine, other[pick.kits[o] ? 0 : 1])) pick.kits[o] = pick.kits[o] ? 0 : 1; setup(); };
    return card(id, id === 'me' ? 'あなた' : '相手', t, pick.kits[i], id, `kit${i}`);
  };
  const re = (f: () => void) => { f(); keep(); setup(); }, court = courtOf(host());
  ui.show(`<section class="screen setup bsetup"><h2>エキシビション</h2><div class="versus2">${side('me', a, 0)}<b class="vsx">VS</b>${side('you', b, 1)}</div>
    <div class="row opts">${choice(h, 'skill', '強さ', settings.skill, SKILLS, (v) => re(() => { settings.skill = v; saveSettings(); }))}${minRow(h, pick.min, MINS, (v) => re(() => { pick.min = v; }), setup)}
    ${mixed ? choice(h, 'rule', 'ルール', pick.rule, [['NBA', 'NBA'], ['FIBA', '国際（FIBA）']], (v) => re(() => { pick.rule = v; })) : `<div class="row"><span class="lab">ルール</span><b>${pick.rule === 'NBA' ? 'NBA' : '国際（FIBA）'}</b></div>`}
    ${choice(h, 'host', 'コート', pick.host, [['me', 'あなたのホーム'], ['you', '相手のホーム']], (v) => re(() => { pick.host = v; dressUp(); }))}<small class="cinfo">${HALL_NAME[court.hall]}・${WOOD_NAME[court.wood]}</small></div>
    <div class="row">${btn('back', 'もどる')}<span class="grow"></span>${btn('go', '試合開始', 'primary')}</div></section>`, h, title, document.querySelector('.bsetup') ? undefined : 'go');
}
const SKILLS: [SkillId, string][] = [['easy', '弱い'], ['normal', '普通'], ['hard', '強い']];
function pickTeam(head: string, now: TeamData, not: string, ok: (t: TeamData) => void, back: () => void, lg: League = now.league, pool = roster) {
  const h: Record<string, () => void> = { back, rnd: () => { const l = pool.filter((t) => t.id !== not); ok(l[Math.floor(Math.random() * l.length)]); } };
  for (const [l] of LEAGUES) h[`l-${l}`] = () => pickTeam(head, now, not, ok, back, l, pool); const list = pool.filter((t) => t.league === lg), confs = [...new Set(list.map((t) => t.conf))]; for (const t of list) h[`t-${t.id}`] = () => ok(t);
  ui.show(`<section class="screen over"><div class="head"><h2>${head}</h2><span class="row">${LEAGUES.map(([l, n]) => btn(`l-${l}`, n, l === lg ? 'on' : '')).join('')}</span><span class="grow"></span>${btn('rnd', 'おまかせ')}${btn('back', 'もどる')}</div>
    <div class="list teams">${confs.map((c) => `${confs.length > 1 ? `<h3>${esc(c)}</h3>` : ''}${list.filter((t) => t.conf === c).map((t) => `<button class="btn tm2 ${t === now ? 'sel' : ''}" data-nav="t-${t.id}">${crest(t)}<span>${esc(t.name)}</span><em>${teamPower(t.players)}</em></button>`).join('')}`).join('')}</div></section>`, h, back, list.includes(now) ? `t-${now.id}` : `l-${lg}`);
}
function start() {
  const o = { teams: [team(pick.me), team(pick.you)] as [TeamData, TeamData], rules: pick.rule, minutes: pick.min, humans: [true, false] as [boolean, boolean], skill: settings.skill, seed: (Math.random() * 1e9) | 0, kits: [...pick.kits] as [0 | 1, 0 | 1] };
  hud.wipe(); ui.clear(); stopShow(); rec.reset(); setTimeout(() => {
    homeSide = pick.host === 'you' ? 1 : 0; enter(new Match(o));
  }, 240);
}
/** コートに入って試合を始める */
function enter(m: Match, again = false) {
  const { teams, rules, minutes } = m.o, home = teams[homeSide];
  match = m; view.attract = false; view.setMatch(m, home); hud.build(m); live = true; paused = false; acc = 0; hud.lead = 0; quality.settle(); touch.reset(); if (drill || m.phase === 'over') return; if (!net && m.manual[0] !== (settings.subs === 'self')) m.setManual(0, settings.subs === 'self');
  if (again) { hud.say('試合の続き', `${qName(m.q)}　残り ${clockText(m.clock)}`, '', 1.6); return; }
  if (game) { const n = nextGame(game.c); if (n) hud.say(n.name, n.note, '', 1.6); }
  hud.say(`${teams[0].short}　対　${teams[1].short}`, `${HALL_NAME[courtOf(home).hall]}　${rules === 'NBA' ? 'NBAルール' : '国際ルール'}　${minutes}分×4`, '', 1.6); hud.say('ジャンプボール', `ボールが上がりきる所で${input.device === 'touch' ? settings.touch === 'puni' ? '画面の右側を長押し' : '［ブロック］' : 'シュートボタン'}`, '', 1.4);
}
function boxHtml(t: TeamId) {
  const l = match.o.teams[t].players, b = match.box[t], f = (a: number, c: number) => `${a}/${c}`, row = (n: string, q: Box, cls = '') => `<tr class="${cls}"><th>${n}</th><td>${Math.round(q.min / 60)}</td><td><b>${q.pts}</b></td><td>${f(q.fgm, q.fga)}</td><td>${f(q.tpm, q.tpa)}</td><td>${f(q.ftm, q.fta)}</td><td>${q.or + q.dr}</td><td>${q.ast}</td><td>${q.stl}</td><td>${q.blk}</td><td>${q.to}</td><td>${q.pf}</td><td>${q.pm > 0 ? '+' : ''}${q.pm}</td></tr>`;
  const tot = b.reduce((s, q) => { const o = { ...s }; for (const k in q) o[k as keyof Box] += q[k as keyof Box]; return o; }, { min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, or: 0, dr: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, pm: 0 }), on = l.map((_, i) => i).filter((i) => b[i].min > 0).sort((x, y) => b[y].min - b[x].min);
  return `<div class="boxs"><table><thead><tr><th>${esc(match.o.teams[t].name)}</th><td>分</td><td>得点</td><td>FG</td><td>3P</td><td>FT</td><td>リバ</td><td>アシ</td><td>スティ</td><td>ブロ</td><td>ミス</td><td>反則</td><td>±</td></tr></thead><tbody>${on.map((i) => row(`<small>${esc(l[i].no)} ${l[i].pos}</small> ${esc(l[i].name)}`, b[i])).join('')}${row('合計', { ...tot, min: 0, pm: match.score[t] - match.score[t ? 0 : 1] }, 'sum')}</tbody></table></div>`;
}
const lineScore = () => `<table class="lines">${[0, 1].map((t) => `<tr style="--c:${kitsFor(match.o.teams[t])[match.o.kits![t]].shirt}"><th>${esc(match.o.teams[t].short)}</th>${match.byQ.map((q) => `<td>${q[t]}</td>`).join('')}<td><b>${match.score[t]}</b></td></tr>`).join('')}</table>`;
let boxTeam: TeamId = 0;
/** クォーターの合間、試合終了、スタッツ */
function interval() {
  const over = match.phase === 'over', h: Record<string, () => void> = {}, redo = () => interval(); for (const t of [0, 1] as TeamId[]) h[`b${t}`] = () => { boxTeam = t; redo(); };
  if (game && !over) stash(); const back = game && leave(game);
  const wait = !!net && !over && net.ready[me()], win = match.score[me()] > match.score[me() ? 0 : 1], next = match.q >= 4 ? '延長へ' : `第${match.q + 1}クォーターへ`; h.next = () => { if (over) { demo(); if (back) back(); else setup(); return; } if (net) { net.ls.command({ k: 'ready' }); return; } match.nextPeriod(); opened(); }; h.room = () => { demo(); online.back(); }; h.again = () => { start(); }; h.title = () => { demo(); title(); };
  h.subs = () => subsView(interval);
  h.clips = () => { ui.clear(); play([...rec.clips], () => interval()); };
  const pts = [0, 1].flatMap((t) => match.box[t].map((b, i) => ({ b, n: match.o.teams[t].players[i], t, v: b.pts + (b.or + b.dr) * 1.1 + b.ast * 1.4 + (b.stl + b.blk) * 2 - b.to * 1.2 - (b.fga - b.fgm) * 0.6 }))).sort((x, y) => y.v + (match.score[y.t] > match.score[y.t ? 0 : 1] ? 4 : 0) - x.v - (match.score[x.t] > match.score[x.t ? 0 : 1] ? 4 : 0))[0];
  ui.show(`<section class="screen over stats2"><h2>${over ? (win ? '勝利！' : '敗戦…') : match.q === 2 ? 'ハーフタイム' : `${match.q > 4 ? qName(match.q) : `第${match.q}クォーター`}終了`}</h2>${lineScore()}${over && pts ? `<p class="mvp">この試合のMVP　<b>${esc(pts.n.name)}</b>（${esc(match.o.teams[pts.t].short)}）　${pts.b.pts}得点・${pts.b.or + pts.b.dr}リバウンド・${pts.b.ast}アシスト</p>` : ''}
    <div class="row">${[0, 1].map((t) => btn(`b${t}`, esc(match.o.teams[t].short), boxTeam === t ? 'on' : '')).join('')}</div>${boxHtml(boxTeam)}<div class="row">${over ? btn('title', 'タイトルへ') + (net || back ? '' : btn('again', 'もう一度')) : ''}${over ? '' : btn('subs', '選手交代')}${rec.clips.length && (over || !net) ? btn('clips', 'リプレイ') : ''}${net && over ? btn('room', '部屋にもどる', 'primary') : btn('next', over ? (back ? (game?.club ? '経営の画面へ' : '大会の画面へ') : '試合の準備へ') : wait ? '相手を待っています…' : next, 'primary', wait ? 'disabled' : '')}</div></section>`, h, null, document.querySelector('.stats2') ? undefined : net && over ? 'room' : 'next');
}
/** 次のクォーターの始まり */
function opened() { ui.clear(); hud.wipe(); hud.say(qName(match.q), match.q === 3 ? '攻める向きが入れ替わります' : match.q > 4 ? '同点のため延長' : '', '', 1.4); }
function pause() {
  if (!live || view.show || match.phase === 'over' || match.phase === 'break') return; if (net) { if (!net.paused && !net.intro) net.ls.command({ k: 'busy', v: true }); return; } if (drill) { drillPause(); return; } stash(); const kind = game && leave(game); paused = true; touch.reset(); const back = () => { paused = false; ui.clear(); input.poll(0); };
  ui.show(`<section class="screen over pausem"><h2>一時停止</h2><p style="margin:0">${qName(match.q)}　${clockText(match.clock)}　${esc(match.o.teams[0].short)} ${match.score[0]} - ${match.score[1]} ${esc(match.o.teams[1].short)}</p><div class="menu">${btn('back', '試合にもどる', 'primary')}${btn('subs', '選手交代')}${btn('box', 'スタッツ')}${btn('how', '遊び方')}${btn('config', '設定')}${btn('quit', kind ? `中断して${game?.club ? '経営' : '大会'}の画面へ` : '試合をやめる')}</div>${zoomRow()}</section>`,
    { back, subs: () => subsView(pause), box: () => stats(pause), how: () => how(pause), config: () => config(pause), quit: () => kind ? (demo(), kind()) : ask('試合をやめますか？', '途中の結果は残りません。', 'やめる', () => { demo(); title(); }, pause), ...zoomH(pause) }, back);
}
/** 選手交代。コートの選手と控えを1人ずつ選ぶと、次にボールが止まったときに入れ替わる */
let subPick = -1, subsAgain: () => void = () => {};
function subsView(back: () => void, focus?: string) {
  subsAgain = () => subsView(back);
  const t = me(), m = match, l = m.o.teams[t].players, on = m.team(t).map((p) => p.who), h: Record<string, () => void> = {}, re = (f?: string) => { if (!net && game) stash(); subsView(back, f); };
  const leave2 = () => { subPick = -1; back(); }, done = (k: string, v: object, local: () => void) => { if (net) net.ls.command({ k, ...v }); else local(); };
  const mode = (v: 'auto' | 'self') => { settings.subs = v; saveSettings(); subPick = -1; done('man', { v: v === 'self' }, () => m.setManual(t, v === 'self')); re(`man-${v}`); };
  const row = (i: number) => {
    const p = m.p.find((q) => q.team === t && q.who === i), out = m.out[t].includes(i), b = m.box[t][i], st = p ? p.stamina : m.rest[t][i] ?? 1, plan = m.plan[t].find(([a, c]) => a === i || c === i), id = `s${i}`;
    h[id] = () => {
      if (subPick < 0 || on.includes(subPick) === on.includes(i)) { subPick = subPick === i ? -1 : i; re(id); return; }
      const [a, c] = on.includes(i) ? [i, subPick] : [subPick, i]; subPick = -1; settings.subs = 'self'; saveSettings(); done('sub', { o: a, i: c }, () => m.orderSub(t, a, c)); re(id);
    };
    return `<button class="pl sb ${subPick === i ? 'sel' : ''} ${plan ? 'pln' : ''} ${out ? 'dim' : ''}" data-nav="${id}" ${out && !p ? 'disabled' : ''}><i>${esc(l[i].pos)}</i><strong>${esc(l[i].name)}<small class="${b.pf >= m.R.foulOut - 1 ? 'bad' : ''}">${plan ? (plan[0] === i ? `→ ${esc(l[plan[1]].name)}` : '次に入ります') : `${b.pts}点　${out ? '退場' : `反則${b.pf}`}`}</small></strong><em>${overall(l[i])}</em><u class="${st < 0.42 ? 'low' : ''}" style="--v:${Math.round(st * 100)}%"></u></button>`;
  };
  const self = m.manual[t], n = m.plan[t].length; h.undo = () => { done('man', { v: self }, () => m.setManual(t, self)); re(); };
  const bench = l.map((_, i) => i).filter((i) => !on.includes(i)).sort((a, b) => +m.out[t].includes(a) - +m.out[t].includes(b) || overall(l[b]) - overall(l[a]));
  ui.show(`<section class="screen over subsv"><div class="head"><h2>選手交代</h2>${choice(h, 'man', '', self ? 'self' : 'auto', [['auto', 'おまかせ'], ['self', '自分で決める']], mode)}<span class="grow"></span>${n ? btn('undo', '取り消す') : ''}${btn('back', 'もどる', 'primary')}</div>
    <p>${subPick >= 0 ? `<b>${esc(l[subPick].name)}</b>と代わる${on.includes(subPick) ? '控え' : 'コート'}の選手を選んでください` : n ? `次にボールが止まったら、${n}人が交代します` : self ? 'コートと控えから1人ずつ選んでください。退場のときだけ、自動で代わります' : '疲れた選手は自動で代わります。選手を選ぶと「自分で決める」に変わります'}</p>
    <div class="cols"><div><h3>コート</h3><div class="list">${on.map(row).join('')}</div></div><div><h3>控え</h3><div class="list">${bench.map(row).join('')}</div></div></div></section>`, { ...h, back: leave2 }, leave2, focus);
}
function stats(back: () => void, t: TeamId = me()) { ui.show(`<section class="screen over"><h2>スタッツ</h2>${lineScore()}<div class="row">${[0, 1].map((i) => btn(`b${i}`, esc(match.o.teams[i].short), i === t ? 'on' : '')).join('')}</div>${boxHtml(t)}${btn('back', 'もどる', 'primary')}</section>`, { b0: () => stats(back, 0), b1: () => stats(back, 1), back }, back); }
function ask(q: string, note: string, yes: string, ok: () => void, no: () => void) { ui.show(`<section class="screen over"><h2>${q}</h2><p>${note}</p><div class="menu">${btn('no', 'もどる')}${btn('yes', yes, 'primary')}</div></section>`, { no, yes: ok }, no, 'no'); }
const zoomBy = (d: number) => { settings.zoom = Math.round(Math.min(1, Math.max(0, settings.zoom + d)) * 10) / 10; saveSettings(); };
const zoomRow = () => `<div class="row vol"><span class="lab">選手の大きさ</span>${btn('z-', '－')}<i style="--v:${settings.zoom * 100}%"></i><b>${Math.round(settings.zoom * 10)}</b>${btn('z+', '＋')}</div>`, zoomH = (re: () => void) => ({ 'z-': () => { zoomBy(-0.1); re(); }, 'z+': () => { zoomBy(0.1); re(); } });
function choice<T extends string>(h: Record<string, () => void>, id: string, label: string, now: T, opts: [T, string][], set: (v: T) => void) { return `<div class="row"><span class="lab">${label}</span>${opts.map(([v, n]) => { h[`${id}-${v}`] = () => set(v); return btn(`${id}-${v}`, n, v === now ? 'on' : ''); }).join('')}</div>`; }
/** 試合時間の行。合言葉を入れるまでは1分のまま */
function minRow(h: Record<string, () => void>, now: number, l: number[], set: (v: number) => void, back: () => void) {
  if (settings.longer) return choice(h, 'min', '1クォーター', String(now), l.map((n) => [String(n), `${n}分`]), (v) => set(+v));
  h.time = () => timeWord(back); return `<div class="row"><span class="lab">1クォーター</span><b>${now}分</b>${btn('time', '時間を変える')}</div>`;
}
/** 合言葉を入れる画面。合えば、この端末ではずっと時間を選べる */
function timeWord(back: () => void) {
  const box = () => document.querySelector<HTMLInputElement>('input[data-in]')!, go = () => {
    if (isTimeWord(box().value)) { settings.longer = true; saveSettings(); back(); return; }
    document.querySelector('[data-bad]')!.textContent = 'パスワードが違います。'; box().value = ''; box().focus();
  };
  ui.show(`<section class="screen over"><h2>試合時間を変える</h2><p>パスワードを入れると、1クォーターの時間を選べるようになります。</p><form class="row"><input data-in type="text" maxlength="20" aria-label="パスワード" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="done"></form><p class="bad" data-bad role="alert"></p><div class="row">${btn('back', 'もどる')}${btn('ok', '決定', 'primary')}</div></section>`, { back, ok: go }, back, 'ok');
  box().form!.onsubmit = (e) => { e.preventDefault(); go(); }; box().onkeydown = (e) => { if (e.key === 'Escape') back(); }; box().focus();
}
function how(back: () => void) {
  const k = (a: Action) => (input.device === 'pad' ? padName(input.bind.pad[a]) : keyName(input.bind.key[a])), t = input.device === 'touch', T = (a: Action, s: string) => (t ? s : `<kbd>${esc(k(a))}</kbd>`), puni = settings.touch === 'puni', ab = settings.touch === 'act', n = (g: string, b: string) => (puni ? g : ab && b === 'ドリブル' ? '［ダッシュ］をはじく' : `［${ab && b === '呼ぶ' ? '壁を呼ぶ' : b}］`);
  ui.show(`<section class="screen over"><h2>遊び方</h2><div class="list howto"><h3>シュート</h3><p>${T('shoot', n('右側を長押し', 'シュート'))}を押すと構えて跳び、離すと打ちます。目盛りの<b class="y">黄色の線</b>で離すと入りやすくなります。守備が近い、遠い、疲れているときは入りにくくなります。押してすぐ離すとシュートのふりになり、その後はもうドリブルできません。</p><p>${t ? 'ダッシュ' : T('dash', '')}でゴールへ向かいながら打つと、レイアップやダンクになります。</p>
    <h3>攻め</h3><p>${T('pass', n('右側をタップ', 'パス'))} パス（${t && ab ? 'ボタンを押したまま味方の方へすべらせ、離すと出ます。軽く押すだけなら、スティックを倒した方の味方へ' : 'スティックを倒した方の味方へ'}。足元に白い輪が出ます）　${T('lob', n('上へはじく', 'ロブ'))} 浮き球のパス　${T('move', n('横へはじく', 'ドリブル'))} ドリブル技　${T('call', n('下へはじく', '呼ぶ'))} 味方が壁を作る（スクリーン）</p>
    <h3>守り</h3><p>${T('pass', n('タップ', '切替'))} ボールに近い味方へ切替　${T('shoot', n('上へはじく', 'ブロック'))} ブロックとリバウンド　${T('move', n('横へはじく', '奪う'))} スティール（失敗すると反則になることがあります）　${T('lob', n('長押し', '寄せる'))} 相手の前に立って体を寄せる　${T('call', n('下へはじく', '味方'))} 味方が手助けに来る</p>
    <h3>覚えておきたいルール</h3><p>24秒以内にシュート（攻撃リバウンドの後は14秒）。8秒以内に相手側へ運び、運んだ後は自分側へ戻れません。ゴール下の色の付いた所に、攻撃側は3秒を超えていられません。${match?.o.rules === 'NBA' ? 'NBAでは守備側にも3秒の決まりがあります。' : ''}ドリブルをやめた後に歩くとトラベリング、もう一度つくとダブルドリブルです。</p><p>選手の反則はNBAで6つ、国際ルールで5つで退場。1クォーターのチームの反則が5つ目からは、相手にフリースローが与えられます。</p>
    <h3>そのほか</h3><p>選手の大きさは、試合中でも${t ? '右上の ＋ と －' : '<kbd>＋</kbd><kbd>－</kbd>キー'}か一時停止の画面で変えられます。疲れた選手は、ボールが止まったときに自動で交代します。一時停止かクォーターの合間の［選手交代］で、自分で選ぶこともできます。</p></div>${btn('back', 'もどる', 'primary')}</section>`, { back }, back);
}
function config(back: () => void) {
  const h: Record<string, () => void> = { back, keys: () => keys(() => config(back)), edit: () => editPad(() => config(back)), sound: () => sounds(() => config(back)), own: () => ownData(() => config(back)), bk: () => backup(() => config(back)) }, redo = () => { saveSettings(); config(back); }; Object.assign(h, zoomH(() => config(back)));
  ui.show(`<section class="screen over"><h2>設定</h2><div class="panel conf">${choice(h, 'q', '画質', settings.quality, [['auto', '自動'], ['low', '軽い'], ['mid', '標準'], ['high', 'きれい']], (v) => { settings.quality = v; quality.apply(); redo(); })}${zoomRow()}
    ${choice(h, 'rep', 'リプレイ', settings.replay ? 'y' : 'n', [['y', 'あり'], ['n', 'なし']], (v) => { settings.replay = v === 'y'; redo(); })}${choice(h, 'touch', 'スマホの操作', settings.touch, [['puni', 'なぞり操作'], ['act', 'アクションボタン'], ['pad', '4ボタン']], (v) => { settings.touch = v; redo(); })}${choice(h, 'dash', 'スマホのダッシュ', settings.dash, [['flick', 'はじく'], ['always', 'いつも'], ['far', '大きく倒す']], (v) => { settings.dash = v; redo(); })}
    <div class="row">${btn('sound', '音の設定')}${btn('edit', 'ボタンの大きさ・位置・濃さ', '', settings.touch !== 'puni' ? '' : 'disabled')}${btn('keys', 'キーとパッドの割り当て')}${btn('own', '名前とエンブレム')}${btn('bk', '記録の控え')}</div></div>${btn('back', 'もどる', 'primary')}</section>`, h, back, document.querySelector('.conf') ? undefined : 'back');
}
/** 経営と大会の記録を、ファイルに書き出したり戻したりする */
function backup(back: () => void, note = '') {
  const NAME = { cup: 'トーナメント', league: 'リーグ戦', club: '経営' }, h: Record<string, () => void> = { back }, redo = (s = '') => backup(back, s), data = packSaves(), d = new Date(), day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  h.out = () => { if (data) void giveFile(`five-odyssey-save-${day}.json`, data).then((r) => redo(r === 'ok' ? '控えのファイルを渡しました。なくさない所に置いてください。' : 'やめました。')); };
  h.in = () => pickFile(async (f) => {
    const say = (t: string) => { const e = document.querySelector('[data-bk]'); if (e) e.textContent = t; }; if (f.size > 20e6) { say('このファイルは大きすぎます。'); return; }
    let b: ReturnType<typeof readSaves> = null; try { b = readSaves(await within(readText(f), 20000)); } catch { say('ファイルを開けませんでした。'); return; } if (!b) { say('控えのファイルではないか、途中で切れています。five-odyssey-save で始まるファイルを選んでください。'); return; }
    const got = b, names = got.list.map((x) => NAME[x.k] + (x.k === 'club' ? `（${(x.v as Club).year}年目）` : '')).join('、');
    ask('控えの記録に入れ替えますか？', `${got.at ? `${esc(got.at)}の控え：` : ''}${names}<br>この端末にある同じ種類の記録は消えます。`, '入れ替える', () => redo(putSaves(got) ? '控えの記録に入れ替えました。' : '保存できませんでした。端末の空きを確かめてください。元の記録はそのままです。'), () => redo());
  });
  ui.show(`<section class="screen over"><h2>記録の控え</h2><div class="panel"><p>経営、トーナメント、リーグ戦の記録は、この端末の中にだけあります。ブラウザのデータを消したり機種を変えたりすると消えるので、ときどき書き出しておくと安心です。</p><p data-bk aria-live="polite">${esc(note || (live ? '試合が終わってから、または試合をやめてから使えます。' : data ? '' : 'まだ書き出せる記録がありません。'))}</p></div><div class="row">${btn('out', 'ファイルに書き出す', 'primary', data && !live ? '' : 'disabled')}${btn('in', '控えから戻す', '', live ? 'disabled' : '')}</div>${btn('back', 'もどる')}</section>`, h, back, 'back');
}
/** 本物の名前とNBAのエンブレムの切り替え。もとのデータは、持ち主が自分で読み込む */
function ownData(back: () => void, note = '') {
  const busy = live, redo = (s = '') => { if (!live) demo(); ownData(back, s); }, h: Record<string, () => void> = { back };
  h.load = () => pickFile(async (f) => {
    const say = (t: string) => { const e = document.querySelector('[data-own]'); if (e) e.textContent = t; }, kb = `${f.name}、${Math.ceil(f.size / 1024)}KB`; let step = 'ファイルを開く';
    try {
      say('読み込んでいます…'); if (f.size > 20e6) { say(`このファイルは大きすぎます（${kb}）。`); return; }
      const s = (await within(readText(f), 20000)).replace(/^\uFEFF/, ''), d = parseOwn(s, TEAMS); if (!d) { say(`自分用データではないか、途中で切れています（${kb}）。five-odyssey-own.json を選んでください。`); return; }
      step = '名前の切り替え'; const kept = await storeOwn(s); settings.real = true; saveSettings(); await useOwn(d); redo(kept ? '読み込みました。' : '読み込みましたが、この端末に保存できませんでした。ページを閉じると消えます。');
    } catch (e) { say(`読み込めませんでした（${step}、${kb}、${e instanceof Error ? e.message || e.name : e}）。`); }
  }, () => { const e = document.querySelector('[data-own]'); if (e) e.textContent = 'ファイルが選ばれませんでした。'; });
  h.del = () => ask('自分用データを消しますか？', 'この端末から消します。元のファイルを読み込めば、また使えます。', '消す', async () => { if (!(await storeOwn(null))) { ownData(back, '消せませんでした。'); return; } await useOwn(null); redo('消しました。'); }, () => ownData(back));
  const c = own && countOwn(own), off = busy ? 'disabled' : '';
  ui.show(`<section class="screen over"><h2>名前とエンブレム</h2><div class="panel conf ownp">${c ? choice(h, 'real', '表示', settings.real ? 'y' : 'n', [['n', '似た名前'], ['y', '本物の名前']], (v) => { if (busy) return; settings.real = v === 'y'; saveSettings(); void useOwn(own).then(() => redo()); }) : ''}
    <p>${c ? `自分用データ：${c.teams}チーム、選手${c.players}人、NBAのエンブレム${c.logos}個` : '自分用データを読み込むと、本物の名前とNBAのエンブレムに切り替えられます。'}</p><p>データはこの端末の中だけに保存し、どこにも送りません。オンライン対戦では、いつも似た名前と、このゲームのエンブレムだけを使います。</p>${busy ? '<p>試合中は変えられません。</p>' : ''}<p data-own>${esc(note)}</p>
    <div class="row">${btn('load', c ? '新しいデータを読み込む' : '自分用データを読み込む', '', off)}${c ? btn('del', 'データを消す', '', off) : ''}</div></div>${btn('back', 'もどる', 'primary')}</section>`, h, back, document.querySelector('.ownp') ? undefined : 'back');
}
function sounds(back: () => void) {
  const h: Record<string, () => void> = { back: () => { sound.onStatus = () => {}; back(); } }, redo = () => sounds(back);
  const vol = (k: 'vBgm' | 'vFx', n: string, test?: () => void) => { const set = (d: number) => () => { settings[k] = Math.round(Math.min(1, Math.max(0, settings[k] + d)) * 10) / 10; saveSettings(); sound.volumes(); test?.(); redo(); }; h[`${k}-`] = set(-0.1); h[`${k}+`] = set(0.1); h[`${k}0`] = set(settings[k] ? -1 : 0.6); return `<div class="row vol"><span class="lab">${n}</span>${btn(`${k}-`, '－')}<i style="--v:${settings[k] * 100}%"></i><b>${Math.round(settings[k] * 10)}</b>${btn(`${k}+`, '＋')}${btn(`${k}0`, settings[k] ? '消す' : '鳴らす')}</div>`; };
  const rows = vol('vBgm', '音楽') + vol('vFx', '効果音と歓声', () => sound.play('swish', 0.9)), info = () => [sound.notice, sound.status].filter(Boolean).join('　');
  h.file = () => pickFile((f) => void sound.useBank(f).then(redo)); h.inner = () => { sound.notice = ''; void sound.useBank(null).then(redo); };
  h.lic = () => { sound.onStatus = () => {}; ui.show(`<section class="screen over"><h2>ライセンス</h2><div class="list lic">${esc(licenses)}</div>${btn('b', 'もどる', 'primary')}</section>`, { b: redo }, redo); };
  ui.show(`<section class="screen over"><h2>音の設定</h2><div class="panel conf snd">${rows}<div class="row"><span class="lab">音楽の音色</span><span class="bank">${settings.bankName ? esc(settings.bankName) : '内蔵の音'}</span>${btn('file', 'SF2・SF3を読み込む')}${btn('inner', '内蔵に戻す', '', settings.bankName ? '' : 'disabled')}</div><p>読み込んだファイルは、この端末の中だけに保存します。</p><p data-status>${esc(info())}</p></div><div class="row">${btn('lic', 'ライセンス')}${btn('back', 'もどる', 'primary')}</div></section>`, h, h.back, document.querySelector('.snd') ? undefined : 'back');
  sound.onStatus = () => { const e = document.querySelector('[data-status]'); if (e) e.textContent = info(); };
}
function editPad(back: () => void) {
  editing = true; const done = () => { editing = false; saveSettings(); back(); }, step = (k: 'size' | 'opacity', d: number, lo: number, hi: number) => () => { settings[k] = Math.round(Math.min(hi, Math.max(lo, settings[k] + d)) * 10) / 10; editPad(back); };
  ui.show(`<section class="screen padedit"><div class="edit-box"><b>指で動かして位置を決めてください</b><div class="row"><span class="lab">大きさ ${Math.round(settings.size * 100)}%</span>${btn('s-', '－')}${btn('s+', '＋')}</div><div class="row"><span class="lab">濃さ ${Math.round(settings.opacity * 100)}%</span>${btn('o-', '－')}${btn('o+', '＋')}</div><div class="row">${btn('reset', '初期設定')}${btn('done', '決定', 'primary')}</div></div></section>`,
    { 's-': step('size', -0.1, 0.7, 1.4), 's+': step('size', 0.1, 0.7, 1.4), 'o-': step('opacity', -0.1, 0.2, 1), 'o+': step('opacity', 0.1, 0.2, 1), reset: () => { settings.size = 1; settings.opacity = 0.6; settings.pos = structuredClone(DEFAULT_POS); editPad(back); }, done }, done, document.querySelector('.padedit') ? undefined : 'done');
}
function keys(back: () => void, wait = '') {
  const h: Record<string, () => void> = { back, reset: () => { input.reset(); keys(back); } }, cell = (kind: 'key' | 'pad', a: Action) => { const id = `${kind}-${a}`; h[id] = () => { if (wait) return; input.rebind(kind, a, () => keys(back)); keys(back, id); }; const none = kind === 'pad' && !input.hasPad(); return btn(id, wait === id ? 'ボタンを押す…' : esc(kind === 'key' ? keyName(input.bind.key[a]) : padName(input.bind.pad[a])), '', none || (wait && wait !== id) ? 'disabled' : ''); };
  const table = (l: typeof ACTIONS) => l.map((a) => `<div class="row" style="flex-wrap:nowrap"><span class="grow" style="font-size:15px">${a.label}</span>${cell('key', a.id)}${cell('pad', a.id)}</div>`).join('');
  ui.show(`<section class="screen over"><h2>キーとパッドの割り当て</h2><p style="margin:0">変えたい項目を選んで、新しいキーかボタンを押してください。左がキーボード、右がゲームパッド${input.hasPad() ? '' : '（未接続）'}です。</p><div class="panel two"><div class="list" style="max-height:none">${table(ACTIONS.slice(0, 7))}</div><div class="list" style="max-height:none">${table(ACTIONS.slice(7))}<div class="row">${btn('reset', '初期設定にもどす', '', wait ? 'disabled' : '')}</div></div></div>${btn('back', 'もどる', 'primary', wait ? 'disabled' : '')}</section>`, h, () => { if (wait) input.cancelCapture(); else back(); }, wait || (document.querySelector('[data-nav^="key-"]') ? undefined : 'back'));
}

// ───────── リプレイ ─────────
let queue: Clip[] = [], after: () => void = () => {}, camNo = 0, cue: { t: number; f: () => void } | null = null, pend: { t: number; kind: Clip['kind']; title: string; note: string } | null = null;
/** 自動の試合のハイライトを見せている間は true。結果が先に分からないようにする */
let reel = false;
function play(l: Clip[], then: () => void) { queue = l.slice(1); after = then; view.show = new ReplayPlayer(l[0], camNo++); hud.replay(`<b>${reel ? 'HIGHLIGHT' : 'REPLAY'}</b><strong>${esc(l[0].title)}</strong><span>${esc(l[0].note)}</span><small>${input.device === 'touch' ? 'タップ' : 'ボタン'}で次へ</small>${l.length > 1 ? '<button data-skip>全部とばす</button>' : ''}`); }
function nextShow() { if (!view.show || cue) return; hud.wipe(); cue = { t: 0.24, f: () => { if (queue.length) play(queue, after); else { const f = after; stopShow(); f(); } } }; }
function stopShow() { view.show = null; reel = false; queue = []; cue = null; pend = null; hud.replay(''); }
document.getElementById('app')!.addEventListener('pointerdown', (e) => { if (view.show && !ui.open) { e.preventDefault(); e.stopPropagation(); if ((e.target as Element).closest?.('[data-skip]')) queue = []; nextShow(); } }, true);

// ───────── トーナメントとリーグ戦 ─────────
const LOOK = { team, crest }, KIND: Record<CompKind, string> = { cup: 'トーナメント', league: 'リーグ戦' };
/** 途中の試合を保存する。試合が終わっていれば何もしない */
function stash() { if (game && !game.done && live && match.phase !== 'over') saveMid(game.c, match, game.club ? 'club' : game.c.kind); }
/** 試合の後に戻る画面 */
const leave = (g: NonNullable<typeof game>) => (g.club ? () => club.menu() : () => compMenu(g.c.kind));
/** 終わった試合の結果を大会に入れて、保存する */
function settle() {
  const g = game!; g.done = true; const h = homeSide === 0, s = match.score, b = match.box, r: [[number, number], number, [Box[], Box[]]] = [h ? [s[0], s[1]] : [s[1], s[0]], Math.max(0, match.q - 4), h ? b : [b[1], b[0]]];
  if (g.club) reportGame(g.club, ...r); else report(g.c, ...r); dropMid(g.club ? 'club' : g.c.kind);
  if (!(g.club ? saveClub(g.club) : saveComp(g.c))) hud.say('保存できませんでした', '端末の空きを確かめてください', '', 3);
}
const tab: Record<CompKind, string> = { cup: 'ko', league: 'tbl' };
function compMenu(kind: CompKind) { const c = loadComp(kind); if (c) compView(c); else compSetup(kind); }
function compView(c: Comp) {
  const n = nextGame(c), mid = n ? loadMid(c, roster) : null, k = c.kind, h: Record<string, () => void> = { back: title }, go = (f: () => void) => () => { f(); dropMid(k); const ok = saveComp(c); compView(c); if (!ok) ask('保存できませんでした', '端末の空きを確かめてください。このまま閉じると、進めた分が消えます。', 'わかりました', () => compView(c), () => compView(c)); };
  h.go = () => { if (mid) begin(c, mid); else begin(c, null); }; h.auto = go(() => skip(c)); h.day = go(() => day(c)); h.end = () => ask('最後まで進めますか？', n ? '残りの自分の試合も、自動で決まります。' : '残りの試合が、自動で決まります。', '進める', go(() => finish(c)), () => compView(c));
  h.skill = () => { settings.skill = SKILLS[(SKILLS.findIndex((s) => s[0] === settings.skill) + 1) % 3][0]; saveSettings(); compView(c); };
  h.fresh = () => ask(`新しい${KIND[k]}を始めますか？`, '今の大会の記録は消えます。', '新しく始める', () => { dropComp(k); compSetup(k); }, () => compView(c));
  const tabs: [string, string][] = [...(c.fix.length ? [['tbl', '順位表'] as [string, string]] : []), ...(c.kind === 'cup' || c.po ? [['ko', c.fix.length ? 'プレーオフ' : '組み合わせ'] as [string, string]] : []), ['day', '日程と結果'], ['lead', '選手の成績'], ['etc', 'その他']]; for (const [t] of tabs) h[`t-${t}`] = () => { tab[k] = t; compView(c); document.querySelector('.compv .body')?.scrollTo(0, 0); };
  const sideOf = (id: string) => { const t = team(id); return `${crest(t)}<span>${esc(t.short)}</span>`; }, mv = c.mvp?.split('|'), mvT = mv && team(mv[0]);
  const top = c.phase === 'done' ? `<div class="champ">${crest(team(c.champion!))}<div><b>優勝　${esc(team(c.champion!).name)}</b><p>${mv && mvT ? `最優秀選手　${esc(mvT.players.find((p) => (p.key ?? p.name) === mv[1])?.name ?? mv[1])}　　` : ''}あなたの成績　${result(c)}</p></div></div>`
    : n ? `<div class="nextg"><div class="vsn">${sideOf(n.home)}<b>対</b>${sideOf(n.away)}</div><small>${n.name}　${n.note}　${n.home === c.me ? '自分のコート' : '相手のコート'}</small><div class="row">${btn('auto', '自動で決める')}${btn('go', mid ? `続きから（${qName(mid.q)}）` : '試合へ', 'primary')}</div></div>`
      : `<div class="nextg"><small>${c.phase === 'league' ? `第${c.round + 1}節は、試合がありません` : alive(c) ? '勝ち抜けが決まりました' : `あなたの成績　${result(c)}`}</small><div class="row">${btn('day', c.phase === 'league' ? 'この節を進める' : '1日進める', 'primary')}</div></div>`;
  const cur = tabs.some((t) => t[0] === tab[k]) ? tab[k] : tabs[0][0], body = cur === 'tbl' ? standings(c, LOOK) : cur === 'ko' ? bracketView(c, LOOK) : cur === 'day' ? schedule(c, LOOK) : cur === 'lead' ? leaderView(c, LOOK) : `<div class="menu etc">${btn('skill', `相手の強さ：${SKILLS.find((s) => s[0] === settings.skill)![1]}`, '', mid ? 'disabled' : '')}${c.phase === 'done' ? '' : btn('end', '最後まで自動で進める')}${btn('fresh', `新しい${KIND[k]}を始める`)}</div><p>${c.teams.length}チーム　1クォーター${c.min}分${c.kind === 'cup' || c.po ? `　勝ち抜けは${c.best > 1 ? `${c.best}戦${(c.best + 1) / 2}勝` : '1試合'}` : ''}${mid ? '<br>途中の試合があるので、強さは変えられません。' : ''}</p>`, sc = document.querySelector('.compv .body'), at = sc ? [sc.scrollLeft, sc.scrollTop] : [0, 0];
  ui.show(`<section class="screen over compv"><div class="head"><h2>${KIND[k]}</h2><span class="row">${tabs.map(([t, l]) => btn(`t-${t}`, l, t === cur ? 'on' : '')).join('')}</span><span class="grow"></span>${btn('back', 'もどる')}</div>${top}<div class="body">${body}</div></section>`, h, title, document.querySelector('.compv') ? undefined : n ? 'go' : 'back');
  document.querySelector('.compv .body')?.scrollTo(at[0], at[1]);
}
/** 大会と経営の試合を始める。m があれば、その続き */
function begin(c: Comp, m: Match | null, k?: Club, T = team, auto = false) {
  const n = nextGame(c)!, home = T(n.home), away = T(n.away), mine = n.home === c.me, kits = autoKits(home, away);
  const o = { teams: (mine ? [home, away] : [away, home]) as [TeamData, TeamData], rules: home.league === 'NBA' && away.league === 'NBA' ? 'NBA' as const : home.league !== 'NBA' && away.league !== 'NBA' ? 'FIBA' as const : c.rule, minutes: c.min, humans: [true, false] as [boolean, boolean], skill: settings.skill, seed: (Math.random() * 1e9) | 0, kits: (mine ? kits : [kits[1], kits[0]]) as [0 | 1, 0 | 1] };
  if (auto) {
    const d = new Digest(m ?? new Match(o)), say = () => `試合を進めています…　${qName(d.m.q)}`; ui.show(`<section class="screen over"><p data-dg>${say()}</p></section>`, {});
    const go = () => {
      if (!d.run(24)) { const e = document.querySelector('[data-dg]'); if (e) e.textContent = say(); setTimeout(go, 0); return; }
      hud.wipe(); setTimeout(() => {
        ui.clear(); stopShow(); rec.reset(); rec.clips = d.clips; game = { c, done: false, club: k }; drill = null; homeSide = mine ? 0 : 1; boxTeam = 0; enter(d.m); settle(); // 見ている途中で閉じても、結果は残る
        if (rec.clips.length && settings.replay) { reel = true; play([...rec.clips], () => interval()); } else interval();
      }, 240);
    }; setTimeout(go, 30); return;
  }
  hud.wipe(); ui.clear(); stopShow(); rec.reset(); setTimeout(() => { game = { c, done: false, club: k }; drill = null; homeSide = mine ? 0 : 1; enter(m ?? new Match(o), !!m); }, 240);
}
const club = new ClubUI({ ui, title, ask, choice, minRow, crest, roster: () => roster, pickTeam: (now, ok, back) => pickTeam('任されるチーム', now, '', ok, back), start: () => pick.me, play: (k, m, T) => begin(k.comp!, m, k, T), watch: (k, m, T) => begin(k.comp!, m, k, T, true) });
const cs = { pool: 'NBA' as PoolId, n: { cup: 8, league: 8 }, best: 1 as Best, laps: 1 as 1 | 2, po: 4 as 0 | 2 | 4 | 8, min: 1, rule: 'NBA' as RuleId, seeded: false, own: null as string[] | null };
const poolOf = (p: PoolId) => roster.filter((t) => inPool(t, p));
function compSetup(kind: CompKind) {
  const h: Record<string, () => void> = { back: title }, re = () => compSetup(kind), my = team(pick.me); if (!inPool(my, cs.pool)) cs.pool = my.league === 'NEXT' ? 'B' : my.league;
  const all = poolOf(cs.pool), sizes = kind === 'cup' ? [4, 8, 16, 32].filter((n) => n <= all.length) : [...new Set([4, 6, 8, 10, 16, ...(all.length <= 30 ? [all.length] : [])])].filter((n) => n <= all.length); if (!sizes.includes(cs.n[kind])) cs.n[kind] = 8;
  const n = cs.n[kind]; if (cs.po >= n) cs.po = n > 4 ? 4 : 2; if (cs.own && (cs.own.length !== n || !cs.own.includes(my.id) || !cs.own.every((id) => inPool(team(id), cs.pool)))) cs.own = null;
  h.me = () => pickTeam('あなたのチーム', my, '', (t) => { pick.me = t.id; if (pick.you === t.id) pick.you = roster.find((q) => q.id !== t.id)!.id; keep(); re(); }, re); h.own = () => pickMany(kind, cs.own ?? [my.id]); h.rnd = () => { cs.own = null; re(); };
  h.go = () => { let l = cs.own; if (!l) { const o = all.filter((t) => t.id !== my.id); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } l = [my.id, ...o.slice(0, n - 1).map((t) => t.id)]; } const c = newComp({ kind, me: my.id, teams: l, pool: cs.pool, best: cs.best, laps: cs.laps, po: cs.po, min: cs.min, rule: cs.rule, seed: (Math.random() * 1e9) | 0, seeded: cs.seeded }); dropComp(kind); tab[kind] = kind === 'cup' ? 'ko' : 'tbl'; saveComp(c); compView(c); };
  const C = <X extends string | number>(id: string, l: string, now: X, o: [X, string][], set: (v: X) => void) => choice(h, id, l, String(now), o.map(([v, t]) => [String(v), t]), (v) => { set(o.find((q) => String(q[0]) === v)![0]); re(); });
  const bests: [Best, string][] = [[1, '1試合'], [3, '3戦2勝'], [5, '5戦3勝'], [7, '7戦4勝']], games = kind === 'cup' ? `優勝まで${Math.log2(n) * (cs.best + 1) / 2}〜${Math.log2(n) * cs.best}試合`.replace(/(\d+)〜\1試合/, '$1試合') : `あなたの試合は${(n - 1) * cs.laps}試合${cs.po ? '＋プレーオフ' : ''}`;
  ui.show(`<section class="screen over csetup"><div class="head"><h2>${KIND[kind]}</h2><span class="grow"></span><small>${games}</small></div><div class="panel conf"><div class="row"><span class="lab">あなた</span>${btn('me', `<span class="mine">${crest(my)}${esc(my.name)}</span>`)}</div>
    ${C('pool', '参加するリーグ', cs.pool, POOLS, (v) => { cs.pool = v; cs.own = null; if (!inPool(my, v)) { pick.me = poolOf(v)[0].id; if (pick.you === pick.me) pick.you = roster.find((t) => t.id !== pick.me)!.id; keep(); } })}${C('n', 'チームの数', n, sizes.map((v) => [v, `${v}`]), (v) => { cs.n[kind] = v; cs.own = null; })}
    <div class="row"><span class="lab">参加チーム</span>${btn('rnd', 'おまかせ', cs.own ? '' : 'on')}${btn('own', '自分で選ぶ', cs.own ? 'on' : '')}</div>
    ${kind === 'league' ? C('laps', '対戦', cs.laps, [[1, '1回ずつ'], [2, '2回ずつ']], (v) => { cs.laps = v; }) + C('po', 'プレーオフ', cs.po, ([[0, 'なし'], [2, '上位2'], [4, '上位4'], [8, '上位8']] as [0 | 2 | 4 | 8, string][]).filter(([v]) => v < n), (v) => { cs.po = v; }) : C('seed', '組み合わせ', cs.seeded ? 'y' : 'n', [['n', '抽選'], ['y', '強さの順']], (v) => { cs.seeded = v === 'y'; })}
    ${kind === 'cup' || cs.po ? C('best', kind === 'cup' ? '勝ち抜け' : 'プレーオフ形式', cs.best, bests, (v) => { cs.best = v; }) : ''}${minRow(h, cs.min, MINS, (v) => { cs.min = v; re(); }, re)}${cs.pool === 'ALL' ? C('rule', 'NBA対Bリーグ', cs.rule, [['NBA', 'NBAルール'], ['FIBA', '国際ルール']], (v) => { cs.rule = v; }) : ''}
    ${C('skill', '強さ', settings.skill, SKILLS, (v) => { settings.skill = v; saveSettings(); })}</div><div class="row">${btn('back', 'もどる')}${btn('go', 'この内容で始める', 'primary')}</div></section>`, h, title, document.querySelector('.csetup') ? undefined : 'go');
}
/** 参加するチームを自分で選ぶ */
function pickMany(kind: CompKind, sel: string[]) {
  const n = cs.n[kind], h: Record<string, () => void> = { back: () => compSetup(kind), ok: () => { cs.own = sel; compSetup(kind); }, fill: () => { const o = poolOf(cs.pool).filter((t) => !sel.includes(t.id)); while (sel.length < n && o.length) sel.push(o.splice(Math.floor(Math.random() * o.length), 1)[0].id); pickMany(kind, sel); } }, l = poolOf(cs.pool);
  for (const t of l) h[`t-${t.id}`] = () => { if (t.id === pick.me) return; const i = sel.indexOf(t.id); if (i >= 0) sel.splice(i, 1); else if (sel.length < n) sel.push(t.id); pickMany(kind, sel); };
  ui.show(`<section class="screen over many"><div class="head"><h2>参加チーム　${sel.length}／${n}</h2><span class="grow"></span>${btn('fill', '残りはおまかせ', '', sel.length < n ? '' : 'disabled')}${btn('ok', '決定', 'primary', sel.length === n ? '' : 'disabled')}${btn('back', 'もどる')}</div><div class="list teams">${LEAGUES.map(([lg, nm]) => { const q = l.filter((t) => t.league === lg); return q.length ? `<h3>${nm}</h3>${q.map((t) => `<button class="btn tm2 ${sel.includes(t.id) ? 'sel' : ''}" data-nav="t-${t.id}">${crest(t)}<span>${esc(t.name)}${t.id === pick.me ? '（あなた）' : ''}</span><em>${teamPower(t.players)}</em></button>`).join('')}` : ''; }).join('')}</div></section>`, h, () => compSetup(kind), document.querySelector('.many') ? undefined : `t-${l[0].id}`);
}

// ───────── 練習 ─────────
const DK = 'five-odyssey:practice', prac: { who: number; done: Record<string, number> } = { who: 0, done: {} };
try { const p = JSON.parse(localStorage.getItem(DK) ?? '{}'); if (Number.isInteger(p.who) && p.who >= 0) prac.who = p.who; if (p.done && typeof p.done === 'object') prac.done = p.done; } catch { /* 初期値で続行 */ }
const keepPrac = () => { try { localStorage.setItem(DK, JSON.stringify(prac)); } catch { /* 保存なしで続行 */ } };
function drillMenu() {
  const my = team(pick.me), h: Record<string, () => void> = { back: title, team: () => pickTeam('練習するチーム', my, '', (t) => { pick.me = t.id; if (pick.you === t.id) pick.you = roster.find((q) => q.id !== t.id)!.id; prac.who = 0; keep(); keepPrac(); drillMenu(); }, drillMenu), who: drillWho }; if (!my.players[prac.who]) prac.who = 0; for (const d of DRILLS) h[d.id] = () => drillStart(d);
  const p = my.players[prac.who]; ui.show(`<section class="screen over dmenu"><div class="head"><h2>練習</h2>${btn('team', `<span class="mine">${crest(my)}${esc(my.short)}</span>`)}${btn('who', `${p.no}　${esc(p.name)}`)}<span class="grow"></span>${btn('back', 'もどる')}</div><div class="list drills">${[...new Set(DRILLS.map((d) => d.group))].map((g) => `<h3>${g}</h3>${DRILLS.filter((d) => d.group === g).map((d) => `<button class="btn" data-nav="${d.id}"><span>${d.name}</span><em>${prac.done[d.id] !== undefined ? `クリア${prac.done[d.id] ? `　最速${prac.done[d.id].toFixed(1)}秒` : ''}` : d.goal ? `目標${d.goal}回` : ''}</em></button>`).join('')}`).join('')}</div></section>`, h, title, document.querySelector('.dmenu') ? undefined : 'dribble');
}
function drillWho() {
  const my = team(pick.me), h: Record<string, () => void> = { back: drillMenu }; my.players.forEach((_, i) => { h[`p${i}`] = () => { prac.who = i; keepPrac(); drillMenu(); }; });
  ui.show(`<section class="screen over"><div class="head"><h2>練習する選手</h2><span class="grow"></span>${btn('back', 'もどる')}</div><div class="list teams">${my.players.map((p, i) => `<button class="btn tm2 ${i === prac.who ? 'sel' : ''}" data-nav="p${i}"><span>${esc(p.no)}　${esc(p.name)}　<small>${p.pos}・${p.cm}cm</small></span><em>${overall(p)}</em></button>`).join('')}</div></section>`, h, drillMenu, `p${prac.who}`);
}
function drillStart(def: DrillDef) {
  const a = team(pick.me), y = team(pick.you), b = y !== a ? y : roster.find((t) => t !== a)!; hud.wipe(); ui.clear(); stopShow(); rec.reset(); setTimeout(() => { game = null; homeSide = 0; drill = new Drill(def, [a, b], prac.who, settings.skill, (Math.random() * 1e9) | 0, autoKits(a, b)); enter(drill.m); view.marks = drill.marks; }, 240);
}
/** 使っている機器での、操作の呼び方 */
function act(a: Act): string {
  const t = input.device === 'touch', puni = settings.touch === 'puni';
  if (a === 'stick') return t ? (puni ? '左側のなぞり' : 'スティック') : input.device === 'pad' ? '左スティック' : '矢印キー';
  if (t && puni) return { shoot: '右側の長押し', pass: '右側のタップ', move: '右側の横はじき', dash: settings.dash === 'flick' ? '左側のはじき' : '左側の大きななぞり', guard: '右側の長押し', steal: '右側の横はじき', jump: '右側の上はじき' }[a];
  if (t && settings.touch === 'act' && a === 'move') return '［ダッシュ］をはじく操作';
  if (t) return `［${{ shoot: 'シュート', pass: 'パス', move: 'ドリブル', dash: 'ダッシュ', guard: '寄せる', steal: '奪う', jump: 'ブロック' }[a]}］`;
  const id = ({ shoot: 'shoot', pass: 'pass', move: 'move', dash: 'dash', guard: 'lob', steal: 'move', jump: 'shoot' } as const)[a]; return input.device === 'pad' ? `${padName(input.bind.pad[id])}ボタン` : `${keyName(input.bind.key[id])}キー`;
}
function drillStep() {
  const d = drill!; d.step(match.ev); view.marks = d.marks; if (d.tick) sound.play('tick', 0.8);
  if (d.now) { const s = d.now === 'ok'; if (s || d.def.id !== 'pass') hud.say(s ? '成功！' : d.def.sec && d.left <= 0 ? '時間切れ' : '失敗', '', s ? 'big' : '', 0.8); sound.play(s ? 'ok' : 'tick', 0.8); }
  hud.drill(`<b>${d.def.name}</b>${esc(d.def.tip(act))}${d.def.goal ? `<span class="cnt">${d.count} / ${d.def.goal}<small>${d.def.sec ? `残り ${Math.ceil(d.left)}秒　` : ''}${d.tries ? `${d.tries}回中${d.count}回成功` : ''}${d.best ? `　最速 ${d.best.toFixed(1)}秒` : ''}</small></span>` : ''}`);
  if (!d.clear || ui.open) return; const old = prac.done[d.def.id]; prac.done[d.def.id] = d.best && old ? Math.min(old, d.best) : d.best || old || 0; keepPrac(); const i = DRILLS.indexOf(d.def), nx = DRILLS[i + 1]; touch.reset();
  ui.show(`<section class="screen over"><h2>クリア！</h2><p>${d.def.name}　${d.tries}回中${d.count}回成功${d.best ? `　最速 ${d.best.toFixed(1)}秒` : ''}</p><div class="menu">${btn('next', `次の練習：${nx.name}`, 'primary')}${btn('again', 'もう一度')}${btn('list', '練習の一覧へ')}</div></section>`, { next: () => drillStart(nx), again: () => drillStart(d.def), list: () => { demo(); drillMenu(); } }, null, 'next');
}
function drillPause() {
  paused = true; touch.reset(); const back = () => { paused = false; ui.clear(); input.poll(0); }, d = drill!;
  ui.show(`<section class="screen over pausem"><h2>${d.def.name}</h2><div class="menu">${btn('back', '練習にもどる', 'primary')}${btn('again', '最初から')}${btn('how', '遊び方')}${btn('config', '設定')}${btn('list', '練習の一覧へ')}</div>${zoomRow()}</section>`, { back, again: () => { paused = false; drillStart(d.def); }, how: () => how(drillPause), config: () => config(drillPause), list: () => { demo(); drillMenu(); }, ...zoomH(drillPause) }, back);
}

// ───────── オンライン対戦 ─────────
const netEl = document.getElementById('net')!;
let shown = false, waitWas = false, stall = 0, pace = 1 / 60;
const online = new Online({
  ui, title, ask, minRow, choice, start: startNet, lost: netLost, pickTeam: (now, ok, back) => pickTeam('あなたのチーム', now, '', ok, back, now.league, TEAMS),
  card: (side, who, t, kit) => card(side, who, t, kit, side === 'me' ? 'me' : '', ''), court: (t) => { const c = courtOf(t); return `${HALL_NAME[c.hall]}・${WOOD_NAME[c.wood]}`; },
});
online.mine = pick.me;
function startNet(s: NetStart) {
  const l = online.link!, g = new NetGame(l.host ? 0 : 1, s.n, { teams: s.teams, rules: s.rules, minutes: s.opts.min, humans: [true, true], skill: 'normal', seed: s.seed, kits: s.kits }, 100);
  hud.wipe(); ui.clear(); stopShow(); rec.reset(); shown = waitWas = false; net = g; homeSide = s.opts.court;
  g.sendSnap = (f, x) => { l.send({ k: 'snap', n: s.n, f, s: x }); };
  online.onSnap = (n, f, x) => { if (n === s.n) g.gotSnap(f, x); };
  l.onBin = (u) => g.ls.recv(u, performance.now());
  g.onSwap = () => { match = g.match; view.swap(match); };
  g.onCmd = () => { if (document.querySelector('.subsv')) subsAgain(); else if (document.querySelector('.npause')) netPause(); else if (g.waiting && document.querySelector('.stats2')) interval(); };
  enter(g.match); if (settings.subs === 'self') g.ls.command({ k: 'man', v: true }); stall = g.ls.heard = performance.now();
}
function endNet() {
  if (net && online.link) for (let i = 0; i < 3; i++) online.link.sendBin(net.ls.packet(performance.now())); // 最後の操作が相手へ届くように
  net = null; netEl.hidden = true; if (online.link) online.link.onBin = () => {};
}
function netLost(why: string) {
  if (!net || net.over) return; // 結果が出た後なら、結果画面はそのまま見られる
  demo(); online.leave();
  ui.show(`<section class="screen over"><h2>対戦が終わりました</h2><p>${esc(why)}</p><div class="row">${btn('title', 'タイトルへ')}${btn('net', 'オンライン対戦へ', 'primary')}</div></section>`, { title, net: () => online.menu() }, title, 'net');
}
const netSend = () => online.link?.sendBin(net!.ls.packet(performance.now()));
function netPause() {
  if (!net) return; const mine = net.busy[me()], go = () => net?.ls.command({ k: 'busy', v: false });
  ui.show(`<section class="screen over npause pausem"><h2>${mine ? '一時停止' : '相手が一時停止中'}</h2><p class="notes">${online.status}（往復 約${Math.round(net.ls.rtt)}ミリ秒）　止めておけるのは1分までです</p><div class="menu">${mine ? btn('go', '試合にもどる', 'primary') : ''}${btn('subs', '選手交代')}${btn('box', 'スタッツ')}${btn('how', '遊び方')}${btn('config', '設定')}${btn('quit', '試合をやめる')}</div>${zoomRow()}</section>`,
    { go, subs: () => subsView(netPause), box: () => stats(netPause), how: () => how(netPause), config: () => config(netPause), quit: () => ask('試合をやめますか？', '相手との対戦が終わります。', 'やめる', title, netPause), ...zoomH(netPause) }, mine ? go : null, mine ? 'go' : 'box');
}
/** オンライン対戦の1画面分。両方の操作がそろったコマだけを進める */
function netFrame(dt: number, now: number) {
  const g = net!, l = online.link; let pad = emptyPad(), moved = false;
  acc = Math.min(0.25, acc + dt * g.ls.rate());
  while (acc >= DT) {
    g.ls.sample(() => (pad = ui.open || g.paused || view.show ? emptyPad() : readPad()));
    if (!g.canStep()) { acc = Math.min(acc, DT); break; }
    acc -= DT; g.step(); stall = now;
    if (g.moved) { moved = true; stepped(pad); }
  }
  if (!moved && now - stall > 100) g.moved = false;
  hud.lead = g.ls.delay * DT;
  // 画面の書き換えが遅い端末では、その分も先送りに含める
  pace += (dt - pace) * 0.05;
  g.ls.tune(Math.max(l?.direct ? DIRECT_GAP : RELAY_GAP, pace * 1000), dt); netSend();
  if (g.paused !== shown) { shown = g.paused; if (shown) netPause(); else if (!g.over) { editing = false; ui.clear(); } }
  if (g.waiting !== waitWas) { waitWas = g.waiting; if (!waitWas) opened(); }
  if ((g.waiting || (g.over && match.pt > 1.8)) && !ui.open && !view.show && !cue) { if (g.over || match.q === 2) boxTeam = me(); interval(); }
  const quiet = now - g.ls.heard; netEl.hidden = g.over || quiet < 800;
  if (!netEl.hidden) { const t = `相手の通信を待っています… ${Math.max(0, Math.ceil((60000 - quiet) / 1000))}`; if (netEl.textContent !== t) netEl.textContent = t; }
  if (quiet > 60000) netLost('相手との接続が切れました。');
}
addEventListener('keydown', (e) => online.key(e.key));

// ───────── 進行 ─────────
input.onUi = (a) => {
  if (view.show && !ui.open) { if (a === 'ok' || a === 'back' || a === 'pause') { if (a !== 'ok') queue = []; nextShow(); } return; }
  if (!ui.open) { if (a === 'pause') pause(); return; }
  if (a === 'ok') ui.ok(); else if (a === 'back' || a === 'pause') ui.onBack?.(); else ui.move(a === 'left' ? -1 : a === 'right' ? 1 : 0, a === 'up' ? -1 : a === 'down' ? 1 : 0);
};
input.onLost = () => { if (live && !paused && !ui.open) pause(); }; document.addEventListener('visibilitychange', () => { if (!document.hidden) return; stash(); input.onLost(); if (net) { net.ls.sample(emptyPad); netSend(); } });
addEventListener('pagehide', stash); touch.onPause = pause; touch.onEdit = () => {}; touch.onZoom = zoomBy;
addEventListener('keydown', (e) => { if (live && !ui.open && (e.key === '+' || e.key === '=' || e.key === ';')) zoomBy(0.1); else if (live && !ui.open && (e.key === '-' || e.key === '_')) zoomBy(-0.1); });
const resize = () => { layoutStage(); view.resize(stage.w, stage.h); }; addEventListener('resize', resize);
/** 画面の上・右を基準にした入力を、カメラの向きに合わせてコートの向きへ直す */
function turn(p: Pad): Pad { const c = Math.cos(view.yaw), s = Math.sin(view.yaw), f = (x: number, z: number): [number, number] => [x * c - z * s, x * s + z * c]; [p.mx, p.mz] = f(p.mx, p.mz); [p.ax, p.az] = f(p.ax, p.az); return p; }
let guard = 0; // メニューを閉じた直後の押しっぱなしを、試合の操作にしない
function readPad(): Pad {
  const pad = turn(input.read()); if (guard > 0) { if (pad.pass || pad.shoot || pad.move || pad.lob) { pad.pass = pad.shoot = pad.move = pad.lob = pad.call = false; } else guard = 0; }
  return pad;
}
function tick() { const pad = live ? readPad() : emptyPad(); match.step([live ? pad : null, null]); stepped(pad); }
/** 1コマ進んだ後の、音、表示、録画 */
function stepped(pad: Pad) {
  if (!drill) rec.push(match); // 録画は10人の試合だけ
  for (const e of match.ev) {
    if (e.type === 'swish' || e.type === 'dunk') view.hit(match.ball.x > 0, e.type === 'dunk'); if (!live) continue;
    sound.event(e, homeSide); if (!drill || e.type === 'call') hud.event(e, match); if (!drill && e.type === 'score' && !e.ft && settings.replay && (e.buzzer || e.kind === 'dunk')) pend = { t: 0, kind: e.buzzer ? 'buzzer' : 'dunk', title: e.buzzer ? 'ブザービーター' : 'ダンク', note: `${match.p[e.id].info.name}　${match.o.teams[e.team].short}` };
  }
  if (drill && live) drillStep(); match.ev = []; if (game && !game.done && match.phase === 'over') settle();
  if (pend && (pend.t += DT) >= 1.05) { const p = pend, c = rec.cut(match, p.t, p.kind, p.title, p.note); pend = null; if (!net) { hud.wipe(); cue = { t: 0.24, f: () => play([c], () => {}) }; } }
  if (live) { const c = match.ctrl[me()]; view.target = match.ball.owner === c && match.phase !== 'ft' ? (match.target(match.p[c], pad)?.id ?? -1) : -1; }
  if (!net && (match.phase === 'break' || match.phase === 'over')) { if (live) { if (match.pt > 1.8 && !pend && !cue && !view.show && !ui.open) { if (match.phase === 'over' || match.q === 2) boxTeam = 0; interval(); } } else if (match.phase === 'over') demo(); else match.nextPeriod(); }
}
function song() { if (!live) return sound.song('menu'); if (reel) return sound.song('match', 0.62); if (match.phase === 'over') return sound.song(match.score[me()] > match.score[me() ? 0 : 1] ? 'win' : 'lose'); if (match.phase === 'break') return sound.song('half'); sound.song('match', ui.open || paused ? 0.5 : 0.62); }
let last = performance.now(), wasOpen = true;
function frame(now: number) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); if (!quality.shouldDraw(now)) return; last = now; quality.measure(dt); input.poll(dt);
  if (wasOpen && !ui.open) guard = 1; wasOpen = ui.open;
  if (cue) { cue.t -= dt; if (cue.t <= 0) { const f = cue.f; cue = null; f(); } }
  let shown = dt; const hold = net ? false : paused || (live && ui.open && match.phase !== 'break' && match.phase !== 'over');
  if (view.show) { shown = view.show.step(dt); if (view.show.hit && view.show.clip.kind === 'block') sound.play('block', 0.7); else if (view.show.hit) { view.hit(view.show.clip.m.ball.x > 0, view.show.clip.kind === 'dunk'); sound.play(view.show.clip.kind === 'dunk' ? 'dunk' : 'swish', 0.6); } if (view.show.done) nextShow(); }
  if (net) netFrame(dt, now);
  else if (!view.show && !hold && !cue) { acc = Math.min(acc + dt, 0.1); while (acc >= DT) { acc -= DT; tick(); if (cue || view.show || (live && ui.open)) { acc = 0; break; } } }
  const still = net ? !net.moved && !net.intro : hold;
  view.render(view.show ? 0 : still ? 1 : Math.min(1, acc / DT), still && !view.show ? 0 : shown);
  const playing = live && !ui.open && !view.show; if (live) hud.update(match, view, input, still ? 0 : dt, me(), playing); touch.update(playing && input.device === 'touch', (match.ctl || match.phase === 'inbound' || match.phase === 'ft') && match.poss === me(), editing);
  sound.scene(live ? match : null, view.cheer, dt); song();
}
async function boot() {
  ui.show('<section class="screen over"><p>準備しています…</p></section>', {});
  try { await loadBody(); } catch (e) { console.warn(e); fail('選手の体を読み込めませんでした', '通信を確かめてから、開き直してください。iPhoneはiOS 16.4以降が必要です。'); return; }
  const saved = await loadOwn(); if (saved) await useOwn(parseOwn(saved, TEAMS));
  view.dressed(); resize(); quality.apply(); demo(); title(); requestAnimationFrame(frame);
  // 招待のリンクから開いたとき
  const invite = new URLSearchParams(location.search).get('room'); if (invite) { history.replaceState(null, '', location.pathname); if (/^\d{6}$/.test(invite)) online.join(invite); }
  if (__SW__ && 'serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('./sw.js').catch(() => {});
}
void boot();
// 自動の確認から状態を見るための口
Object.assign(window, { five: { get match() { return match; }, get net() { return net; }, get online() { return online; }, view, tick, settings } });
