import './ui/style.css';
import teamsJson from './data/teams.json';
import licenses from './licenses.txt?raw';
import { sound } from './audio/audio.ts';
import { ACTIONS, Input, keyName, padName, type Action } from './input/input.ts';
import { Touch } from './input/touch.ts';
import { courtOf, HALL_NAME, WOOD_NAME } from './render/arena.ts';
import { loadBody } from './render/body.ts';
import { QualityCtl } from './render/quality.ts';
import { Recorder, ReplayPlayer, type Clip } from './render/replay.ts';
import { View } from './render/view.ts';
import { DEFAULT_POS, saveSettings, settings, type SkillId } from './settings.ts';
import { DT, Match, overall, stat, teamPower } from './sim/match.ts';
import { emptyPad, type Pad } from './sim/pad.ts';
import type { RuleId } from './sim/rules.ts';
import type { Box, League, TeamData, TeamId } from './sim/types.ts';
import { lum } from './ui/color.ts';
import { esc, Nav } from './ui/dom.ts';
import { clockText, Hud, qName } from './ui/hud.ts';
import { autoKits, clash, kitsFor, kitSvg } from './ui/kit.ts';
import { layoutStage, stage } from './ui/stage.ts';

declare const __SW__: boolean;
const TEAMS = teamsJson as unknown as TeamData[], LEAGUES: [League, string][] = [['NBA', 'NBA'], ['PREMIER', 'B.PREMIER'], ['ONE', 'B.ONE'], ['NEXT', 'B.NEXT']];
const ui = new Nav(document.getElementById('ui')!), hud = new Hud(document.getElementById('hud')!), input = new Input(), touch = new Touch(document.getElementById('touch')!); input.touch = touch; ui.onAct = (k) => sound.play(k, 0.5);
layoutStage();
const btn = (id: string, n: string, cls = '', more = '') => `<button class="btn ${cls}" data-nav="${id}" ${more}><span>${n}</span></button>`;
const fail = (h: string, p: string) => ui.show(`<section class="screen over"><h2>${h}</h2><p>${p}</p></section>`, {});
let view: View;
try { view = new View(document.getElementById('view') as HTMLCanvasElement); } catch (e) { fail('3D表示を始められませんでした', 'ブラウザの設定で「ハードウェアアクセラレーション（WebGL）」を有効にしてから、開き直してください。'); throw e; }

const quality = new QualityCtl(view), rec = new Recorder(); let match: Match, live = false, paused = false, editing = false, acc = 0;
const team = (id: string) => TEAMS.find((t) => t.id === id) ?? TEAMS[0], any = () => TEAMS[Math.floor(Math.random() * TEAMS.length)];
interface Pick { me: string; you: string; min: number; rule: RuleId; host: 'me' | 'you'; kits: [0 | 1, 0 | 1] }
const PK = 'five-odyssey:pick', pick: Pick = { me: 'lal', you: 'bos', min: 3, rule: 'NBA', host: 'you', kits: [0, 0] };
try { Object.assign(pick, JSON.parse(localStorage.getItem(PK) ?? '{}')); } catch { /* 初期値で続行 */ }
if (!TEAMS.some((t) => t.id === pick.me)) pick.me = TEAMS[0].id; if (!TEAMS.some((t) => t.id === pick.you) || pick.you === pick.me) pick.you = TEAMS.find((t) => t.id !== pick.me)!.id;
const keep = () => { try { localStorage.setItem(PK, JSON.stringify(pick)); } catch { /* 保存なしで続行 */ } };
const host = () => team(pick.host === 'me' ? pick.me : pick.you);
/** ホーム側を優先して、色の離れた組み合わせを選ぶ */
function dressUp() { const h = pick.host === 'me', [a, b] = h ? autoKits(team(pick.me), team(pick.you)) : autoKits(team(pick.you), team(pick.me)); pick.kits = h ? [a, b] : [b, a]; }

// ───────── 画面 ─────────
function demo() {
  live = paused = false; stopShow(); const a = any(); let b = any(); while (b === a || b.league !== a.league) b = any();
  match = new Match({ teams: [a, b], rules: a.league === 'NBA' ? 'NBA' : 'FIBA', minutes: 5, humans: [false, false], skill: 'normal', seed: (Math.random() * 1e9) | 0, kits: autoKits(a, b) }); view.attract = true; view.setMatch(match, a); hud.clear(); quality.settle();
}
function title() {
  if (live || !match) demo();
  ui.show(`<section class="screen title"><h1 class="logo">FIVE<br>ODYSSEY<small>ファイブ・オデッセイ</small></h1><div class="menu">${btn('play', 'エキシビション', 'primary')}${btn('how', '遊び方')}${btn('config', '設定')}
    <span class="keys" ${input.device === 'touch' ? 'hidden' : ''}>矢印キー／スティックで選び、<kbd>${esc(keyName(input.bind.key.pass))}</kbd><kbd>${esc(padName(input.bind.pad.pass))}</kbd>で決定</span></div></section>`, { play: setup, how: () => how(title), config: () => config(title) }, null, 'play');
}
const BARS: [string, (t: TeamData) => number][] = [['攻撃', (t) => mean(t, (p) => (stat(p, 'ins') + stat(p, 'mid') + stat(p, 'pas')) / 3)], ['3点', (t) => mean(t, (p) => stat(p, 'tri'))], ['守備', (t) => mean(t, (p) => (stat(p, 'def') + stat(p, 'stl') + stat(p, 'blk')) / 3)], ['リバウンド', (t) => mean(t, (p) => stat(p, 'reb'))], ['速さ', (t) => mean(t, (p) => stat(p, 'spd'))]];
const mean = (t: TeamData, f: (p: TeamData['players'][0]) => number) => t.players.slice(0, 8).reduce((s, p) => s + f(p), 0) / 8;
const crest = (t: TeamData) => { const d = lum(t.c1) > 0.6 ? '#141a2c' : '#fff'; return `<svg class="crest" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="${t.c1}" stroke="${t.c2}" stroke-width="7"/><path d="M50 4v92M4 50h92M18 16q24 34 0 68M82 16q-24 34 0 68" fill="none" stroke="${d}" stroke-width="2.500" opacity=".22"/><text x="50" y="61" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-style="italic" font-weight="900" font-size="31" fill="${d}" stroke="${t.c1}" stroke-width="5" paint-order="stroke">${t.code}</text></svg>`; };
const leagueName = (t: TeamData) => (t.league === 'NBA' ? `NBA ${t.conf}` : `${LEAGUES.find((l) => l[0] === t.league)![1]}${t.conf ? ` ${t.conf}` : ''}`);
function setup() {
  const a = team(pick.me), b = team(pick.you), h: Record<string, () => void> = { back: title, go: () => { keep(); start(); } }, mixed = (a.league === 'NBA') !== (b.league === 'NBA');
  if (!mixed) pick.rule = a.league === 'NBA' ? 'NBA' : 'FIBA';
  const side = (id: 'me' | 'you', t: TeamData, i: 0 | 1) => {
    h[id] = () => pickTeam(id, t.league); const k = kitsFor(t), c = courtOf(t); void c;
    h[`kit${i}`] = () => { pick.kits[i] = pick.kits[i] ? 0 : 1; const o = i ? 0 : 1, mine = kitsFor(t)[pick.kits[i]], other = kitsFor(team(i ? pick.me : pick.you)); if (clash(mine, other[pick.kits[o]]) && !clash(mine, other[pick.kits[o] ? 0 : 1])) pick.kits[o] = pick.kits[o] ? 0 : 1; setup(); };
    return `<div class="tside s-${id}" style="--c:${t.c1}"><button class="tcard" data-nav="${id}"><small>${id === 'me' ? 'あなた' : '相手'}　${esc(leagueName(t))}</small><span class="in">${crest(t)}<span class="bars">${BARS.map(([n, f]) => `<span>${n}<i style="--v:${Math.max(6, (f(t) - 35) * 1.75)}%"></i></span>`).join('')}</span></span><strong>${esc(t.name)}</strong><em>総合 ${teamPower(t.players)}</em></button><button class="kitb" data-nav="kit${i}">${kitSvg(k[pick.kits[i]], t.players[0].no)}<span>${pick.kits[i] ? '2nd' : '1st'}</span></button></div>`;
  };
  const re = (f: () => void) => { f(); keep(); setup(); }, court = courtOf(host());
  ui.show(`<section class="screen setup bsetup"><h2>エキシビション</h2><div class="versus2">${side('me', a, 0)}<b class="vsx">VS</b>${side('you', b, 1)}</div>
    <div class="row opts">${choice(h, 'skill', '強さ', settings.skill, SKILLS, (v) => re(() => { settings.skill = v; saveSettings(); }))}${choice(h, 'min', '1クォーター', String(pick.min), [['1', '1分'], ['3', '3分'], ['5', '5分'], ['10', '10分'], ['12', '12分']], (v) => re(() => { pick.min = +v; }))}
    ${mixed ? choice(h, 'rule', 'ルール', pick.rule, [['NBA', 'NBA'], ['FIBA', '国際（FIBA）']], (v) => re(() => { pick.rule = v; })) : `<div class="row"><span class="lab">ルール</span><b>${pick.rule === 'NBA' ? 'NBA' : '国際（FIBA）'}</b></div>`}
    ${choice(h, 'host', 'コート', pick.host, [['me', 'あなたのホーム'], ['you', '相手のホーム']], (v) => re(() => { pick.host = v; dressUp(); }))}<small class="cinfo">${HALL_NAME[court.hall]}・${WOOD_NAME[court.wood]}</small></div>
    <div class="row">${btn('back', 'もどる')}<span class="grow"></span>${btn('go', '試合開始', 'primary')}</div></section>`, h, title, document.querySelector('.bsetup') ? undefined : 'go');
}
const SKILLS: [SkillId, string][] = [['easy', '弱い'], ['normal', '普通'], ['hard', '強い']];
function pickTeam(id: 'me' | 'you', lg: League) {
  const h: Record<string, () => void> = { back: setup, rnd: () => { let t = any(); while (t.id === pick[id === 'me' ? 'you' : 'me']) t = any(); set(t); } }, set = (t: TeamData) => { const o = id === 'me' ? 'you' : 'me'; if (pick[o] === t.id) pick[o] = pick[id]; pick[id] = t.id; dressUp(); keep(); setup(); };
  for (const [l] of LEAGUES) h[`l-${l}`] = () => pickTeam(id, l); const list = TEAMS.filter((t) => t.league === lg), confs = [...new Set(list.map((t) => t.conf))]; for (const t of list) h[`t-${t.id}`] = () => set(t);
  ui.show(`<section class="screen over"><div class="head"><h2>${id === 'me' ? 'あなたのチーム' : '相手チーム'}</h2><span class="row">${LEAGUES.map(([l, n]) => btn(`l-${l}`, n, l === lg ? 'on' : '')).join('')}</span><span class="grow"></span>${btn('rnd', 'おまかせ')}${btn('back', 'もどる')}</div>
    <div class="list teams">${confs.map((c) => `${confs.length > 1 ? `<h3>${esc(c)}</h3>` : ''}${list.filter((t) => t.conf === c).map((t) => `<button class="btn tm2 ${t.id === pick[id] ? 'sel' : ''}" data-nav="t-${t.id}">${crest(t)}<span>${esc(t.name)}</span><em>${teamPower(t.players)}</em></button>`).join('')}`).join('')}</div></section>`, h, setup, list.some((t) => t.id === pick[id]) ? `t-${pick[id]}` : `l-${lg}`);
}
function start() {
  const o = { teams: [team(pick.me), team(pick.you)] as [TeamData, TeamData], rules: pick.rule, minutes: pick.min, humans: [true, false] as [boolean, boolean], skill: settings.skill, seed: (Math.random() * 1e9) | 0, kits: [...pick.kits] as [0 | 1, 0 | 1] };
  hud.wipe(); ui.clear(); stopShow(); rec.reset(); setTimeout(() => {
    match = new Match(o); view.attract = false; view.setMatch(match, host()); hud.build(match); live = true; paused = false; acc = 0; quality.settle(); touch.reset();
    hud.say(`${o.teams[0].short}　対　${o.teams[1].short}`, `${HALL_NAME[courtOf(host()).hall]}　${pick.rule === 'NBA' ? 'NBAルール' : '国際ルール'}　${pick.min}分×4`, '', 1.6); hud.say('ジャンプボール', `ボールが上がりきる所で${input.device === 'touch' ? '画面の右側を長押し' : 'シュートボタン'}`, '', 1.4);
  }, 240);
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
  const win = match.score[0] > match.score[1], next = match.q >= 4 ? '延長へ' : `第${match.q + 1}クォーターへ`; h.next = () => { if (over) { demo(); setup(); return; } ui.clear(); hud.wipe(); match.nextPeriod(); hud.say(qName(match.q), match.q === 3 ? '攻める向きが入れ替わります' : match.q > 4 ? '同点のため延長' : '', '', 1.4); }; h.again = () => { start(); }; h.title = () => { demo(); title(); };
  h.clips = () => { ui.clear(); play([...rec.clips], () => interval()); };
  const pts = [0, 1].flatMap((t) => match.box[t].map((b, i) => ({ b, n: match.o.teams[t].players[i], t, v: b.pts + (b.or + b.dr) * 1.1 + b.ast * 1.4 + (b.stl + b.blk) * 2 - b.to * 1.2 - (b.fga - b.fgm) * 0.6 }))).sort((x, y) => y.v + (match.score[y.t] > match.score[y.t ? 0 : 1] ? 4 : 0) - x.v - (match.score[x.t] > match.score[x.t ? 0 : 1] ? 4 : 0))[0];
  ui.show(`<section class="screen over stats2"><h2>${over ? (win ? '勝利！' : '敗戦…') : match.q === 2 ? 'ハーフタイム' : `${match.q > 4 ? qName(match.q) : `第${match.q}クォーター`}終了`}</h2>${lineScore()}${over && pts ? `<p class="mvp">この試合のMVP　<b>${esc(pts.n.name)}</b>（${esc(match.o.teams[pts.t].short)}）　${pts.b.pts}得点・${pts.b.or + pts.b.dr}リバウンド・${pts.b.ast}アシスト</p>` : ''}
    <div class="row">${[0, 1].map((t) => btn(`b${t}`, esc(match.o.teams[t].short), boxTeam === t ? 'on' : '')).join('')}</div>${boxHtml(boxTeam)}<div class="row">${over ? btn('title', 'タイトルへ') + btn('again', 'もう一度') : ''}${rec.clips.length ? btn('clips', 'リプレイ') : ''}${btn('next', over ? '試合の準備へ' : next, 'primary')}</div></section>`, h, null, document.querySelector('.stats2') ? undefined : 'next');
}
function pause() {
  if (!live || view.show || match.phase === 'over' || match.phase === 'break') return; paused = true; touch.reset(); const back = () => { paused = false; ui.clear(); input.poll(0); };
  ui.show(`<section class="screen over pausem"><h2>一時停止</h2><p style="margin:0">${qName(match.q)}　${clockText(match.clock)}　${esc(match.o.teams[0].short)} ${match.score[0]} - ${match.score[1]} ${esc(match.o.teams[1].short)}</p><div class="menu">${btn('back', '試合にもどる', 'primary')}${btn('box', 'スタッツ')}${btn('how', '遊び方')}${btn('config', '設定')}${btn('quit', '試合をやめる')}</div>${zoomRow()}</section>`,
    { back, box: () => { let t: TeamId = 0; const sh = () => ui.show(`<section class="screen over"><h2>スタッツ</h2>${lineScore()}<div class="row">${[0, 1].map((i) => btn(`b${i}`, esc(match.o.teams[i].short), i === t ? 'on' : '')).join('')}</div>${boxHtml(t)}${btn('back', 'もどる', 'primary')}</section>`, { b0: () => { t = 0; sh(); }, b1: () => { t = 1; sh(); }, back: pause }, pause); sh(); }, how: () => how(pause), config: () => config(pause), quit: () => ask('試合をやめますか？', '途中の結果は残りません。', 'やめる', () => { demo(); title(); }, pause), ...zoomH(pause) }, back);
}
function ask(q: string, note: string, yes: string, ok: () => void, no: () => void) { ui.show(`<section class="screen over"><h2>${q}</h2><p>${note}</p><div class="menu">${btn('no', 'もどる')}${btn('yes', yes, 'primary')}</div></section>`, { no, yes: ok }, no, 'no'); }
const zoomBy = (d: number) => { settings.zoom = Math.round(Math.min(1, Math.max(0, settings.zoom + d)) * 10) / 10; saveSettings(); };
const zoomRow = () => `<div class="row vol"><span class="lab">選手の大きさ</span>${btn('z-', '－')}<i style="--v:${settings.zoom * 100}%"></i><b>${Math.round(settings.zoom * 10)}</b>${btn('z+', '＋')}</div>`, zoomH = (re: () => void) => ({ 'z-': () => { zoomBy(-0.1); re(); }, 'z+': () => { zoomBy(0.1); re(); } });
function choice<T extends string>(h: Record<string, () => void>, id: string, label: string, now: T, opts: [T, string][], set: (v: T) => void) { return `<div class="row"><span class="lab">${label}</span>${opts.map(([v, n]) => { h[`${id}-${v}`] = () => set(v); return btn(`${id}-${v}`, n, v === now ? 'on' : ''); }).join('')}</div>`; }
function how(back: () => void) {
  const k = (a: Action) => (input.device === 'pad' ? padName(input.bind.pad[a]) : keyName(input.bind.key[a])), t = input.device === 'touch', T = (a: Action, s: string) => (t ? s : `<kbd>${esc(k(a))}</kbd>`), puni = settings.touch === 'puni', n = (g: string, b: string) => (puni ? g : `［${b}］`);
  ui.show(`<section class="screen over"><h2>遊び方</h2><div class="list howto"><h3>シュート</h3><p>${T('shoot', n('右側を長押し', 'シュート'))}を押すと構えて跳び、離すと打ちます。目盛りの<b class="y">黄色の線</b>で離すと入りやすくなります。守備が近い、遠い、疲れているときは入りにくくなります。押してすぐ離すとシュートのふりになり、その後はもうドリブルできません。</p><p>${t ? 'ダッシュ' : T('dash', '')}でゴールへ向かいながら打つと、レイアップやダンクになります。</p>
    <h3>攻め</h3><p>${T('pass', n('右側をタップ', 'パス'))} パス（スティックを倒した方の味方へ。足元に白い輪が出ます）　${T('lob', n('上へはじく', 'ロブ'))} 浮き球のパス　${T('move', n('横へはじく', 'ドリブル'))} ドリブル技　${T('call', n('下へはじく', '呼ぶ'))} 味方が壁を作る（スクリーン）</p>
    <h3>守り</h3><p>${T('pass', n('タップ', '切替'))} ボールに近い味方へ切替　${T('shoot', n('上へはじく', 'ブロック'))} ブロックとリバウンド　${T('move', n('横へはじく', '奪う'))} スティール（失敗すると反則になることがあります）　${T('lob', n('長押し', '寄せる'))} 相手の前に立って体を寄せる　${T('call', n('下へはじく', '味方'))} 味方が手助けに来る</p>
    <h3>覚えておきたいルール</h3><p>24秒以内にシュート（攻撃リバウンドの後は14秒）。8秒以内に相手側へ運び、運んだ後は自分側へ戻れません。ゴール下の色の付いた所に、攻撃側は3秒を超えていられません。${match?.o.rules === 'NBA' ? 'NBAでは守備側にも3秒の決まりがあります。' : ''}ドリブルをやめた後に歩くとトラベリング、もう一度つくとダブルドリブルです。</p><p>選手の反則はNBAで6つ、国際ルールで5つで退場。1クォーターのチームの反則が5つ目からは、相手にフリースローが与えられます。</p>
    <h3>そのほか</h3><p>選手の大きさは、試合中でも${t ? '右上の ＋ と －' : '<kbd>＋</kbd><kbd>－</kbd>キー'}か一時停止の画面で変えられます。疲れた選手は、ボールが止まったときに自動で交代します。</p></div>${btn('back', 'もどる', 'primary')}</section>`, { back }, back);
}
function config(back: () => void) {
  const h: Record<string, () => void> = { back, keys: () => keys(() => config(back)), edit: () => editPad(() => config(back)), sound: () => sounds(() => config(back)) }, redo = () => { saveSettings(); config(back); }; Object.assign(h, zoomH(() => config(back)));
  ui.show(`<section class="screen over"><h2>設定</h2><div class="panel conf">${choice(h, 'q', '画質', settings.quality, [['auto', '自動'], ['low', '軽い'], ['mid', '標準'], ['high', 'きれい']], (v) => { settings.quality = v; quality.apply(); redo(); })}${zoomRow()}
    ${choice(h, 'rep', 'リプレイ', settings.replay ? 'y' : 'n', [['y', 'あり'], ['n', 'なし']], (v) => { settings.replay = v === 'y'; redo(); })}${choice(h, 'touch', 'スマホの操作', settings.touch, [['puni', 'なぞり操作'], ['pad', '画面のコントローラー']], (v) => { settings.touch = v; redo(); })}${choice(h, 'dash', 'スマホのダッシュ', settings.dash, [['flick', 'はじく'], ['always', 'いつも'], ['far', '大きく倒す']], (v) => { settings.dash = v; redo(); })}
    <div class="row">${btn('sound', '音の設定')}${btn('edit', 'ボタンの大きさ・位置・濃さ', '', settings.touch === 'pad' ? '' : 'disabled')}${btn('keys', 'キーとパッドの割り当て')}</div></div>${btn('back', 'もどる', 'primary')}</section>`, h, back, document.querySelector('.conf') ? undefined : 'back');
}
function sounds(back: () => void) {
  const h: Record<string, () => void> = { back: () => { sound.onStatus = () => {}; back(); } }, redo = () => sounds(back);
  const vol = (k: 'vBgm' | 'vFx', n: string, test?: () => void) => { const set = (d: number) => () => { settings[k] = Math.round(Math.min(1, Math.max(0, settings[k] + d)) * 10) / 10; saveSettings(); sound.volumes(); test?.(); redo(); }; h[`${k}-`] = set(-0.1); h[`${k}+`] = set(0.1); h[`${k}0`] = set(settings[k] ? -1 : 0.6); return `<div class="row vol"><span class="lab">${n}</span>${btn(`${k}-`, '－')}<i style="--v:${settings[k] * 100}%"></i><b>${Math.round(settings[k] * 10)}</b>${btn(`${k}+`, '＋')}${btn(`${k}0`, settings[k] ? '消す' : '鳴らす')}</div>`; };
  const rows = vol('vBgm', '音楽') + vol('vFx', '効果音と歓声', () => sound.play('swish', 0.9)), info = () => [sound.notice, sound.status].filter(Boolean).join('　');
  h.file = () => { const i = document.createElement('input'); i.type = 'file'; i.onchange = () => { if (i.files?.[0]) void sound.useBank(i.files[0]).then(redo); }; i.click(); }; h.inner = () => { sound.notice = ''; void sound.useBank(null).then(redo); };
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
function play(l: Clip[], then: () => void) { queue = l.slice(1); after = then; view.show = new ReplayPlayer(l[0], camNo++); hud.replay(`<b>REPLAY</b><strong>${esc(l[0].title)}</strong><span>${esc(l[0].note)}</span><small>${input.device === 'touch' ? 'タップ' : 'ボタン'}で次へ</small>`); }
function nextShow() { if (!view.show || cue) return; hud.wipe(); cue = { t: 0.24, f: () => { if (queue.length) play(queue, after); else { const f = after; stopShow(); f(); } } }; }
function stopShow() { view.show = null; queue = []; cue = null; pend = null; hud.replay(''); }
document.getElementById('app')!.addEventListener('pointerdown', (e) => { if (view.show && !ui.open) { e.preventDefault(); e.stopPropagation(); nextShow(); } }, true);

// ───────── 進行 ─────────
input.onUi = (a) => {
  if (view.show && !ui.open) { if (a === 'ok' || a === 'back' || a === 'pause') nextShow(); return; }
  if (!ui.open) { if (a === 'pause') pause(); return; }
  if (a === 'ok') ui.ok(); else if (a === 'back' || a === 'pause') ui.onBack?.(); else ui.move(a === 'left' ? -1 : a === 'right' ? 1 : 0, a === 'up' ? -1 : a === 'down' ? 1 : 0);
};
input.onLost = () => { if (live && !paused && !ui.open) pause(); }; document.addEventListener('visibilitychange', () => { if (document.hidden) input.onLost(); });
touch.onPause = pause; touch.onEdit = () => {}; touch.onZoom = zoomBy;
addEventListener('keydown', (e) => { if (live && !ui.open && (e.key === '+' || e.key === '=' || e.key === ';')) zoomBy(0.1); else if (live && !ui.open && (e.key === '-' || e.key === '_')) zoomBy(-0.1); });
const resize = () => { layoutStage(); view.resize(stage.w, stage.h); }; addEventListener('resize', resize);
/** 画面の上・右を基準にした入力を、カメラの向きに合わせてコートの向きへ直す */
function turn(p: Pad): Pad { const c = Math.cos(view.yaw), s = Math.sin(view.yaw), f = (x: number, z: number): [number, number] => [x * c - z * s, x * s + z * c]; [p.mx, p.mz] = f(p.mx, p.mz); [p.ax, p.az] = f(p.ax, p.az); return p; }
let guard = 0; // メニューを閉じた直後の押しっぱなしを、試合の操作にしない
function tick() {
  let pad = emptyPad(); if (live) { pad = turn(input.read()); if (guard > 0) { if (pad.pass || pad.shoot || pad.move || pad.lob) { pad.pass = pad.shoot = pad.move = pad.lob = pad.call = false; } else guard = 0; } }
  match.step([live ? pad : null, null]); rec.push(match);
  const home: TeamId = live && pick.host === 'you' ? 1 : 0;
  for (const e of match.ev) {
    if (e.type === 'swish' || e.type === 'dunk') view.hit(match.ball.x > 0, e.type === 'dunk'); if (!live) continue;
    sound.event(e, home); hud.event(e, match); if (e.type === 'score' && !e.ft && settings.replay && (e.buzzer || e.kind === 'dunk')) pend = { t: 0, kind: e.buzzer ? 'buzzer' : 'dunk', title: e.buzzer ? 'ブザービーター' : 'ダンク', note: `${match.p[e.id].info.name}　${match.o.teams[e.team].short}` };
  }
  match.ev = [];
  if (pend && (pend.t += DT) >= 1.05) { const p = pend, c = rec.cut(match, p.t, p.kind, p.title, p.note); pend = null; hud.wipe(); cue = { t: 0.24, f: () => play([c], () => {}) }; }
  if (live) view.target = match.ball.owner === match.ctrl[0] && match.phase !== 'ft' ? (match.target(match.p[match.ctrl[0]], pad)?.id ?? -1) : -1;
  if (match.phase === 'break' || match.phase === 'over') { if (live) { if (match.pt > 1.8 && !pend && !cue && !view.show && !ui.open) { if (match.phase === 'over' || match.q === 2) boxTeam = 0; interval(); } } else if (match.phase === 'over') demo(); else match.nextPeriod(); }
}
function song() { if (!live) return sound.song('menu'); if (match.phase === 'over') return sound.song(match.score[0] > match.score[1] ? 'win' : 'lose'); if (match.phase === 'break') return sound.song('half'); sound.song('match', ui.open || paused ? 0.5 : 0.62); }
let last = performance.now(), wasOpen = true;
function frame(now: number) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); if (!quality.shouldDraw(now)) return; last = now; quality.measure(dt); input.poll(dt);
  if (wasOpen && !ui.open) guard = 1; wasOpen = ui.open;
  if (cue) { cue.t -= dt; if (cue.t <= 0) { const f = cue.f; cue = null; f(); } }
  let shown = dt; const hold = paused || (live && ui.open && match.phase !== 'break' && match.phase !== 'over');
  if (view.show) { shown = view.show.step(dt); if (view.show.hit) { view.hit(view.show.clip.m.ball.x > 0, view.show.clip.kind === 'dunk'); sound.play(view.show.clip.kind === 'dunk' ? 'dunk' : 'swish', 0.6); } if (view.show.done) nextShow(); }
  else if (!hold && !cue) { acc = Math.min(acc + dt, 0.1); while (acc >= DT) { acc -= DT; tick(); if (cue || view.show || (live && ui.open)) { acc = 0; break; } } }
  view.render(view.show ? 0 : hold ? 1 : acc / DT, hold && !view.show ? 0 : shown);
  const playing = live && !ui.open && !view.show; if (live) hud.update(match, view, input, dt, 0, playing); touch.update(playing && input.device === 'touch', match.ctl ? match.poss === 0 : match.phase === 'inbound' || match.phase === 'ft' ? match.poss === 0 : false, editing);
  sound.scene(live ? match : null, view.cheer, dt); song();
}
async function boot() {
  ui.show('<section class="screen over"><p>準備しています…</p></section>', {});
  try { await loadBody(); } catch (e) { console.warn(e); fail('選手の体を読み込めませんでした', '通信を確かめてから、開き直してください。iPhoneはiOS 16.4以降が必要です。'); return; }
  view.dressed(); resize(); quality.apply(); demo(); title(); requestAnimationFrame(frame);
  if (__SW__ && 'serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('./sw.js').catch(() => {});
}
void overall; void boot();
if (import.meta.env.DEV) Object.assign(window, { five: { get match() { return match; }, view, tick, settings } });
