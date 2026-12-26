import { TEAMS } from '../data/teams.ts';
import { overall, teamPower } from '../sim/match.ts';
import { STATS, type Box, type League, type PlayerData, type Pos, type Stat, type TeamData } from '../sim/types.ts';
import { clamp, Rng } from '../sim/util.ts';
import { checkComp, day, newComp, nextGame, report, result, skip, table, winner, withSquads, type Comp } from './comp.ts';

/** 経営モード。お金は億円。年俸の上限や年齢などは、このゲームのための数字 */
export type ClubLeague = 'NBA' | 'PREMIER' | 'ONE';
export const CLUB_LEAGUES: [ClubLeague, string][] = [['NBA', 'NBA'], ['PREMIER', 'B.PREMIER'], ['ONE', 'B.ONE・B.NEXT']];
export const leagueOf = (l: League): ClubLeague => (l === 'NEXT' ? 'ONE' : l);
export const CAP: Record<ClubLeague, number> = { NBA: 240, PREMIER: 8, ONE: 4 };
export const MAX = 15, MIN = 10, HARD = 1.2;
export type Train = 'even' | 'shoot' | 'def' | 'body';
export const TRAINS: [Train, string, Stat[]][] = [['even', 'バランス', []], ['shoot', 'シュート', ['ins', 'mid', 'tri', 'ft']], ['def', '守り', ['def', 'stl', 'blk', 'reb']], ['body', '走りと技', ['spd', 'jmp', 'sta', 'hnd', 'pas']]];
export type Fac = 'arena' | 'gym' | 'scout';
export const FACS: [Fac, string, string][] = [['arena', 'アリーナ', '入れるお客さんが増える'], ['gym', '練習場', '選手が伸びやすくなる'], ['scout', 'スカウト', 'ドラフトの見立てが正確になる']];
/** 選手。n は似た名前、src は元のチーム（本物の名前の表示に使う） */
export interface CP { id: number; n: string; src?: string; no: string; pos: Pos; cm: number; r: number[]; skin: number; hair: number; look?: PlayerData['look']; age: number; pot: number; sal: number; yrs: number; /** ドラフト前の見立ての誤差 */ e?: [number, number]; /** この年は交渉に応じない */ no2?: number }
export type Phase = 'pre' | 'season' | 'sum' | 'renew' | 'draft' | 'fired';
export interface Hist { year: number; team: string; rank: number; w: number; l: number; res: string; champ: string; mvp: string | null; profit: number }
export interface Club {
  v: 1; me: string; lg: ClubLeague; year: number; rng: number; min: number; teams: string[]; sq: Record<string, number[]>; ps: Record<string, CP>; fa: number[]; next: number;
  phase: Phase; comp: Comp | null; cash: number; fac: Record<Fac, number>; ticket: 0 | 1 | 2; train: Train; fan: number; trust: number; goal: number; /** 相場。[最高の選手の総合, 下がり方] */ mk: [number, number];
  book: Record<string, number>; hist: Hist[]; exp: number[]; draft: { order: string[]; pool: number[]; at: number; log: [string, number][] } | null; news: string[]; sum: { rank: number; res: string; trust: number } | null; built: Fac | null; /** 前の年の最終順位 */ last?: string[]; /** 始めたときのリーグの平均の総合 */ base: number; laps?: 1 | 2;
}
export const ovr = (p: CP) => overall(p as unknown as PlayerData);
const round = (v: number) => Math.round(v * 1000) / 1000;
/** 乱数を1回分使って、状態を保存データに戻す */
function rand<X>(c: Club, f: (r: Rng) => X): X { const r = new Rng(c.rng); const x = f(r); c.rng = r.s; return x; }
const shuffle = <X>(l: X[], r: Rng) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const pick = <X>(l: readonly X[], r: Rng) => l[Math.floor(r.next() * l.length)];
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0; return new Rng(h).next(); };
export const cap = (c: Club) => CAP[c.lg];
export const squadOf = (c: Club, id: string) => c.sq[id].map((i) => c.ps[i]);
export const payroll = (c: Club, id = c.me) => c.sq[id].reduce((s, i) => s + c.ps[i].sal, 0);
export const minPay = (c: Club) => cap(c) * 0.008;
const worth = (o: number, mk: [number, number], cp: number) => cp * clamp(0.3 * Math.exp((o - mk[0]) / mk[1]), 0.008, 0.35);
export const market = (c: Club, p: CP) => worth(ovr(p), c.mk, cap(c));
/** 相場を、リーグ全体の年俸が上限の85%ほどになるように決める */
function calibrate(squads: CP[][], cp: number): [number, number] {
  const o = squads.flatMap((l) => l.map(ovr)).sort((a, b) => b - a), top = o[Math.floor(o.length * 0.02)]; let lo = 1, hi = 40;
  for (let i = 0; i < 30; i++) { const k = (lo + hi) / 2, s = o.reduce((q, v) => q + worth(v, [top, k], cp), 0) / squads.length; if (s > cp * 0.85) hi = k; else lo = k; } return [top, Math.round(lo * 100) / 100];
}
const big = (p: CP) => p.pos === 'C' || p.pos === 'PF', guard = (p: CP) => p.pos === 'PG' || p.pos === 'SG';
/** 先発（ガード2、ウイング1、大きい選手2）と控えの順に並べる */
export function arrange(c: Club, id: string) {
  const l = squadOf(c, id).sort((a, b) => ovr(b) - ovr(a)), out: CP[] = [], take = (f: (p: CP) => boolean) => { const i = Math.max(0, l.findIndex(f)); if (l.length) out.push(...l.splice(i, 1)); };
  take(guard); take(guard); take((p) => p.pos === 'SF'); take(big); take(big); c.sq[id] = [...out, ...l].map((p) => p.id);
}
export const power = (c: Club, id: string) => teamPower(squadOf(c, id) as unknown as PlayerData[]);
const info = (p: CP): PlayerData => ({ no: p.no, name: p.n, pos: p.pos, cm: p.cm, r: p.r, skin: p.skin, hair: p.hair, ...(p.look ? { look: p.look } : {}) });
/** 画面と試合で使うチーム。base は表示用の名簿（本物の名前なら、その選手だけ本物の名前になる） */
export function teamData(c: Club, id: string, base: TeamData[]): TeamData {
  return { ...base.find((t) => t.id === id)!, players: squadOf(c, id).map((p) => { const n = nameOf(p, base); return n === p.n ? info(p) : { ...info(p), name: n, key: p.n }; }) };
}
export const nameOf = (p: CP, base: TeamData[]) => (p.src && base.find((t) => t.id === p.src)?.players.find((q) => (q.key ?? q.name) === p.n)?.name) || p.n;
const inSquads = <X>(c: Club, f: () => X) => { const m = new Map<string, PlayerData[]>(); return withSquads((id) => { let l = m.get(id); if (!l) m.set(id, l = squadOf(c, id).map(info)); return l; }, f); };
function join(c: Club, id: string, p: CP) {
  const used = new Set(squadOf(c, id).map((q) => q.no)); if (used.has(p.no)) for (let i = 1; i < 100; i++) if (!used.has(String(i))) { p.no = String(i); break; }
  c.fa = c.fa.filter((i) => i !== p.id); c.sq[id].push(p.id); if (id !== c.me) arrange(c, id);
}
const leave = (c: Club, id: string, pid: number) => { c.sq[id] = c.sq[id].filter((i) => i !== pid); };
const money = (c: Club, k: string, v: number) => { c.cash = round(c.cash + v); c.book[k] = round((c.book[k] ?? 0) + v); };
/** お知らせの中の選手名。表示のときに nameOf で置き換える */
export const tag = (p: CP) => `«${p.src ?? ''}|${p.n}»`;
export const news = (c: Club, s: string) => { c.news.unshift(s); c.news.length = Math.min(c.news.length, 30); };

// ───────── 始める
/** 年齢の情報は集めていないので、名前から決まる架空の年齢を付ける */
const ageOf = (n: string, o: number, avg: number) => Math.round(o > avg + 9 ? 23 + hash(n) * 8 : 21 + hash(n) * 14);
export function newClub(o: { me: string; n: number; min: number; seed: number }): Club {
  const my = TEAMS.find((t) => t.id === o.me)!, lg = leagueOf(my.league), r = new Rng(o.seed), others = shuffle(TEAMS.filter((t) => leagueOf(t.league) === lg && t.id !== o.me), r).slice(0, o.n - 1), l = [my, ...others], cp = CAP[lg];
  const c: Club = { v: 1, me: o.me, lg, year: 1, rng: 0, min: o.min, teams: l.map((t) => t.id), sq: {}, ps: {}, fa: [], next: 1, phase: 'pre', comp: null, cash: cp * 0.3, fac: { arena: 1, gym: 1, scout: 1 }, ticket: 1, train: 'even', fan: 50, trust: 50, goal: 1, mk: [90, 10], book: {}, hist: [], exp: [], draft: null, news: [], sum: null, built: null, base: 0 };
  const os = l.flatMap((t) => t.players.map(overall)), avg = os.reduce((a, b) => a + b, 0) / os.length;
  for (const t of l) {
    c.sq[t.id] = []; const ps = t.players.map((p) => { const w = overall(p), age = ageOf(p.name, w, avg), id = c.next++; return (c.ps[id] = { id, n: p.name, src: t.id, no: p.no, pos: p.pos, cm: p.cm, r: [...p.r], skin: p.skin, hair: p.hair, look: p.look, age, pot: Math.round(w + (age < 28 ? r.next() * (28 - age) * 1.3 : 0)), sal: 0, yrs: 1 + Math.floor(r.next() * 4) }); }).sort((a, b) => ovr(b) - ovr(a));
    c.sq[t.id] = ps.slice(0, MAX).map((p) => p.id); c.fa.push(...ps.slice(MAX).map((p) => p.id)); arrange(c, t.id);
  }
  c.mk = calibrate(l.map((t) => squadOf(c, t.id)), cp); c.base = level(c);
  for (const t of l) { const q = squadOf(c, t.id); for (const p of q) p.sal = round(market(c, p) * r.range(0.88, 1.1)); const s = payroll(c, t.id), lim = cp * r.range(0.86, 0.98); if (s > lim) for (const p of q) p.sal = round(Math.max(minPay(c) * 0.8, p.sal * lim / s)); }
  c.rng = r.s; while (c.fa.length < o.n) rand(c, (q) => freshFA(c, q)); setGoal(c); news(c, '新しいゼネラルマネージャーに就任しました'); return c;
}
/** リーグ全体の、主な選手の平均 */
const level = (c: Club) => { const o = c.teams.flatMap((t) => squadOf(c, t).map(ovr).sort((a, b) => b - a).slice(0, 10)); return o.reduce((a, b) => a + b, 0) / o.length; };
export const rankOfPower = (c: Club) => [...c.teams].sort((a, b) => power(c, b) - power(c, a)).indexOf(c.me) + 1;
/** 今の戦力での目標。始めるときに決まる。戦力を落としても、真ん中より少し下までは求められる */
export const goalNow = (c: Club) => clamp(Math.round(rankOfPower(c) * 0.9 + 1), 2, Math.max(2, Math.ceil(c.teams.length * 0.6)));
function setGoal(c: Club) { c.goal = goalNow(c); }

// ───────── 新しい選手
const SEI = '佐藤 鈴木 高橋 田中 伊藤 渡辺 山本 中村 小林 加藤 吉田 山田 佐々木 山口 松本 井上 木村 林 斎藤 清水 山崎 森 池田 橋本 阿部 石川 山下 中島 石井 小川 前田 岡田 長谷川 藤田 後藤 近藤 村上 遠藤 青木 坂本'.split(' ');
const MEI = '大輝 翔太 拓海 健太 蓮 悠斗 陸 海斗 颯太 大和 樹 涼介 隼人 直樹 航平 駿 亮太 匠 優斗 和也 慎吾 智也 雄大 翼 光希 陽向 奏太 晴翔 圭佑 将大'.split(' ');
function makeName(c: Club, r: Rng): string {
  const used = new Set(Object.values(c.ps).map((p) => p.n)); let n = '';
  for (let i = 0; i < 60; i++) { if (c.lg === 'NBA') { const l = TEAMS.filter((t) => t.league === 'NBA'), part = () => pick(pick(l, r).players, r).name.split('・'), a = part(), b = part(); if (a.length < 2 || b.length < 2) continue; n = `${a[0]}・${b.at(-1)}`; } else n = `${pick(SEI, r)} ${pick(MEI, r)}`; if (!used.has(n) && !TEAMS.some((t) => t.players.some((p) => p.name === n))) return n; } return `${n}2世`;
}
/** 総合が o くらいの選手を作る。体格と能力の形は、リーグの同じポジションの選手を手本にする */
function make(c: Club, r: Rng, o: number, age: number, pot: number): CP {
  const l = TEAMS.filter((t) => leagueOf(t.league) === c.lg), m = pick(pick(l, r).players, r), v = pick(l.flatMap((t) => t.players).filter((p) => p.pos === m.pos && (p.skin === m.skin || c.lg === 'NBA')), r) ?? m, d = o - overall(m), id = c.next++;
  return (c.ps[id] = { id, n: makeName(c, r), no: String(Math.floor(r.next() * 56)), pos: m.pos, cm: Math.round(m.cm + r.range(-3, 3)), r: m.r.map((x) => Math.round(clamp(x + d + r.gauss() * 2, 25, 99))), skin: v.skin, hair: v.hair, ...(v.look ? { look: v.look } : {}), age, pot: Math.round(pot), sal: 0, yrs: 0 });
}
const levels = (c: Club) => { const o = c.teams.flatMap((t) => squadOf(c, t).map(ovr)).sort((a, b) => b - a), at = (q: number) => o[Math.floor((o.length - 1) * q)]; return { top: at(0.02), good: at(0.25), mid: at(0.55), low: at(0.9) }; };
function freshFA(c: Club, r: Rng) { const v = levels(c), o = r.range(v.low - 5, v.mid), age = Math.round(r.range(23, 33)), p = make(c, r, o, age, o + (age < 27 ? 2 : 0)); c.fa.push(p.id); return p; }

// ───────── 移籍
export const open = (c: Club) => c.phase === 'pre' || (c.phase === 'season' && c.comp!.phase === 'league' && c.comp!.round < Math.ceil(((c.teams.length - 1) * c.comp!.laps) * 0.7));
/** 自由契約の選手が求める年俸。シーズンに入ると下がる */
export const ask = (c: Club, p: CP) => round(Math.max(minPay(c), market(c, p) * (0.94 + hash(`${p.n}${c.year}`) * 0.2) * (c.phase === 'season' ? 0.8 : 1)));
/** 応じてくれる見込み。人気、信頼、相場より下の選手ほど上がる */
export const chance = (c: Club, p: CP) => (p.no2 === c.year ? 0 : clamp(0.42 + c.fan / 160 + (c.trust - 50) / 300 + (levels(c).good - ovr(p)) * 0.05, 0.12, 1));
export function whyNot(c: Club, p: CP): string {
  if (!open(c)) return '今は契約できる期間ではありません'; if (c.sq[c.me].length >= (c.phase === 'season' ? MAX : MAX + 3)) return '選手の枠がいっぱいです'; if (p.no2 === c.year) return '今年は交渉に応じません';
  return payroll(c) + ask(c, p) > cap(c) && ask(c, p) > minPay(c) * 1.02 ? '年俸の上限を超えます' : '';
}
export function sign(c: Club, id: number, yrs: number): boolean {
  const p = c.ps[id]; if (!c.fa.includes(id) || whyNot(c, p)) return false; const pay = ask(c, p), ok = rand(c, (r) => r.next()) < chance(c, p);
  if (!ok) { p.no2 = c.year; news(c, `${tag(p)}に断られました`); return false; } p.sal = pay; p.yrs = clamp(Math.round(yrs), 1, 4); join(c, c.me, p); news(c, `${tag(p)}と契約しました`); return true;
}
/** 放出の費用。今年の年俸の半分 */
export const cutCost = (p: CP) => round(p.sal * 0.5);
export function release(c: Club, id: number): boolean { if (!open(c) || !c.sq[c.me].includes(id) || (c.phase === 'season' && c.sq[c.me].length <= MIN)) return false; const p = c.ps[id]; money(c, '契約の解除', -cutCost(p)); leave(c, c.me, id); p.sal = p.yrs = 0; p.no2 = c.year; c.fa.push(id); news(c, `${tag(p)}を放出しました`); return true; }
/** 交換での値打ち。能力、若さと伸びしろ、割安な契約を見る */
export function value(c: Club, p: CP) { const o = ovr(p), fut = p.age <= 27 ? Math.max(0, p.pot - o) * 0.45 : -(p.age - 27) * 0.55, m = worth(o + fut, c.mk, cap(c)); return Math.max(cap(c) * 0.003, m + (market(c, p) - p.sal) * 0.25 * Math.min(3, p.yrs)); }
export interface Deal { ok: boolean; why: string; /** 相手から見た得の割合。1で釣り合い */ rate: number }
export function judge(c: Club, you: string, give: number[], get: number[]): Deal {
  const no = (why: string, rate = 0) => ({ ok: false, why, rate }); if (!give.length || !get.length) return no('出す選手と、もらう選手を選んでください'); const V = (l: number[]) => l.reduce((s, i) => s + value(c, c.ps[i]), 0), S = (l: number[]) => l.reduce((s, i) => s + c.ps[i].sal, 0), rate = V(give) / V(get);
  if (!open(c)) return no('今は交換できる期間ではありません', rate); const d = S(get) - S(give), mine = c.sq[c.me].length - give.length + get.length, his = c.sq[you].length + give.length - get.length;
  if (mine > (c.phase === 'season' ? MAX : MAX + 3) || his > MAX) return no('選手の枠を超えます', rate); if (mine < MIN || his < MIN) return no('選手が足りなくなります', rate);
  if (d > S(give) * 0.1 && payroll(c) + d > cap(c)) return no('あなたの年俸が上限を超えます', rate); if (-d > S(get) * 0.1 && payroll(c, you) - d > cap(c)) return no('相手の年俸が上限を超えます', rate);
  return rate >= 1.08 ? { ok: true, why: '相手は応じます', rate } : no(rate > 0.9 ? 'もう少しで応じそうです' : '相手に得がありません', rate);
}
export function trade(c: Club, you: string, give: number[], get: number[]): boolean {
  if (!judge(c, you, give, get).ok || !give.every((i) => c.sq[c.me].includes(i)) || !get.every((i) => c.sq[you].includes(i))) return false;
  for (const i of give) leave(c, c.me, i); for (const i of get) leave(c, you, i); for (const i of give) join(c, you, c.ps[i]); for (const i of get) join(c, c.me, c.ps[i]);
  news(c, `交換：${give.map((i) => tag(c.ps[i])).join('、')} ⇄ ${get.map((i) => tag(c.ps[i])).join('、')}`); return true;
}
export function swap(c: Club, a: number, b: number) { const l = c.sq[c.me], i = l.indexOf(a), j = l.indexOf(b); if (i >= 0 && j >= 0) [l[i], l[j]] = [l[j], l[i]]; }
/** 相手チームの補強。人数を満たすまで、上限の中で一番よい選手と契約する */
function cpuFill(c: Club, id: string, upto: number, r: Rng) {
  while (c.sq[id].length > MAX) { const w = squadOf(c, id).sort((a, b) => value(c, a) - value(c, b))[0]; leave(c, id, w.id); w.sal = w.yrs = 0; c.fa.push(w.id); }
  while (c.sq[id].length < upto) {
    const room = cap(c) - payroll(c, id), q = squadOf(c, id), bigs = q.filter(big).length, need = (p: CP) => (bigs < 4 && big(p) ? 4 : 0), l = c.fa.map((i) => c.ps[i]).sort((a, b) => ovr(b) + need(b) - ovr(a) - need(a)), p = l.find((x) => ask(c, x) <= room) ?? l.find((x) => ask(c, x) <= minPay(c) * 1.6) ?? freshFA(c, r);
    p.sal = round(ask(c, p) <= room ? ask(c, p) : minPay(c)); p.yrs = 1 + Math.floor(r.next() * 3); join(c, id, p);
  }
}

// ───────── 施設とお金
export const buildCost = (c: Club, f: Fac) => round(cap(c) * 0.1 * c.fac[f]);
/** 施設は1年に1つだけ良くできる */
export function build(c: Club, f: Fac): boolean { if (c.built || c.fac[f] >= 5 || c.cash < buildCost(c, f)) return false; money(c, '施設の工事', -buildCost(c, f)); c.fac[f]++; c.built = f; news(c, `${FACS.find((x) => x[0] === f)![1]}をレベル${c.fac[f]}にしました`); return true; }
const PRICE = [0.8, 1, 1.25], PULL = [0.12, 0, -0.15];
/** 客席の埋まり具合 */
export const crowd = (c: Club) => clamp(0.32 + c.fan / 130 + PULL[c.ticket], 0.1, 1);
const gate = (c: Club) => cap(c) * 0.58 * crowd(c) * (1 + (c.fac.arena - 1) * 0.16) * PRICE[c.ticket];
const upkeep = (c: Club) => cap(c) * 0.012 * (c.fac.arena + c.fac.gym + c.fac.scout);
export const seasonGames = (c: Club) => (c.teams.length - 1) * (c.comp?.laps ?? 1);
/** 1年の収支の見通し */
export function forecast(c: Club) { const pay = payroll(c); return { gate: gate(c), sponsor: sponsor(c), pay, up: upkeep(c), tax: tax(c), net: gate(c) + sponsor(c) - pay - upkeep(c) - tax(c) }; }
const sponsor = (c: Club) => cap(c) * (0.34 + c.fan * 0.0045), tax = (c: Club) => Math.max(0, payroll(c) - cap(c)) * 1.5;

// ───────── シーズン
export const cannotStart = (c: Club) => { const n = c.sq[c.me].length; return n < MIN ? `選手が${MIN}人以上必要です（今${n}人）` : n > MAX ? `選手は${MAX}人までです（今${n}人）。放出か交換で減らしてください` : ''; };
export function startSeason(c: Club, laps: 1 | 2 = 1): boolean {
  if (c.phase !== 'pre' || cannotStart(c)) return false; const n = c.teams.length;
  rand(c, (r) => { for (const id of shuffle(c.teams.filter((t) => t !== c.me), r)) cpuFill(c, id, 13, r); c.comp = newComp({ kind: 'league', me: c.me, teams: c.teams, pool: c.lg === 'NBA' ? 'NBA' : 'B', best: 3, laps, po: n >= 16 ? 8 : 4, min: c.min, rule: c.lg === 'NBA' ? 'NBA' : 'FIBA', seed: Math.floor(r.next() * 1e9), seeded: false }); });
  c.phase = 'season'; setGoal(c); money(c, 'スポンサーと分配金', sponsor(c)); news(c, `${c.year}年目のシーズンが始まりました`); return true;
}
/** 自分のこれまでの試合。古い順 */
export function mine(c: Club): { opp: string; home: boolean; s: [number, number]; ko: boolean }[] {
  const q = c.comp; if (!q) return []; const l = q.fix.filter((f) => f.g && (f.h === c.me || f.a === c.me)).sort((a, b) => a.r - b.r).map((f) => { const h = f.h === c.me; return { opp: h ? f.a : f.h, home: h, s: (h ? f.g!.s : [f.g!.s[1], f.g!.s[0]]) as [number, number], ko: false }; });
  const H = 'HAH'; for (const r of q.ko) for (const t of r) if (t.a === c.me || t.b === c.me) t.g.forEach((g, i) => { const up = t.a === c.me; l.push({ opp: up ? t.b : t.a, home: (H[i] === 'H') === up, s: up ? g.s : [g.s[1], g.s[0]], ko: true }); }); return l;
}
/** 試合が進んだ分の収入と支払い、人気の動きを入れる */
function settle(c: Club, before: number) {
  const g = seasonGames(c); for (const m of mine(c).slice(before)) {
    const won = m.s[0] > m.s[1]; if (m.home) money(c, '入場料とグッズ', m.ko ? gate(c) / 9 : gate(c) / (g / 2)); if (!m.ko) { money(c, '選手の年俸', -payroll(c) / g); money(c, '施設の維持', -upkeep(c) / g); }
    c.fan = clamp(c.fan + (won ? 1 : -0.85) * (m.ko ? 1.5 : 16 / g) + (50 - c.fan) * (0.5 / g) + (1 - c.ticket) * (2 / g), 5, 100);
  }
  if (c.comp!.phase === 'done') close(c);
}
const step = (c: Club, f: (q: Comp) => void) => { if (c.phase !== 'season') return; const n = mine(c).length; inSquads(c, () => f(c.comp!)); settle(c, n); };
export const reportGame = (c: Club, s: [number, number], ot: number, box: [Box[], Box[]]) => step(c, (q) => report(q, s, ot, box));
export const autoGame = (c: Club) => step(c, skip);
export const passDay = (c: Club) => step(c, day);
export const next = (c: Club) => (c.phase === 'season' && c.comp ? nextGame(c.comp) : null);
/** 終わりまで自動で進める。league ならリーグ戦の終わりまで */
export function rush(c: Club, league: boolean) { for (let i = 0; i < 200 && c.phase === 'season' && !(league && c.comp!.phase !== 'league'); i++) autoGame(c); }
function close(c: Club) {
  const q = c.comp!, rows = table(q), rank = rows.findIndex((r) => r.id === c.me) + 1, me = rows[rank - 1], res = result(q), n = c.teams.length, won = q.champion === c.me, final = q.ko.at(-1)!.some((t) => (t.a === c.me || t.b === c.me) && winner(t, q.best));
  money(c, '成績の賞金', cap(c) * (won ? 0.2 : final ? 0.1 : rank <= q.po ? 0.04 : 0)); if (tax(c)) money(c, '上限を超えた分の税', -tax(c));
  const old = c.trust; c.trust = clamp(Math.round(c.trust + (c.goal - rank) * (rank > c.goal ? 48 : 26) / n + (rank <= c.goal ? 6 : -4) + (won ? 25 : final ? 10 : 0) - (c.cash < 0 ? 18 : 0)), 0, 100); if (won) c.fan = clamp(c.fan + 8, 5, 100);
  c.hist.unshift({ year: c.year, team: c.me, rank, w: me.w, l: me.l, res, champ: q.champion!, mvp: q.mvp, profit: round(Object.values(c.book).reduce((a, b) => a + b, 0)) }); c.hist.length = Math.min(c.hist.length, 40);
  c.last = rows.map((r) => r.id); c.sum = { rank, res, trust: c.trust - old }; c.phase = 'sum'; if (c.trust > 0 && c.trust <= 25) news(c, 'オーナーの信頼が残りわずかです。来季も目標に届かないと、解任されるかもしれません'); news(c, `${c.year}年目：${rank}位${res === `${rank}位` ? '' : `、${res}`}`);
}

// ───────── シーズンの後
/** 1年分の成長と衰え。d は総合の変化の目安 */
function grow(c: Club, p: CP, r: Rng, own: boolean, drift: number) {
  const a = p.age, o = ovr(p); let d = a <= 21 ? r.range(0.6, 3.6) : a <= 24 ? r.range(0, 2.8) : a <= 27 ? r.range(-0.6, 1.6) : a <= 30 ? r.range(-1.2, 0.8) : a <= 33 ? r.range(-2.6, 0.2) : r.range(-4.6, -0.6);
  if (own) d += (c.fac.gym - 1) * 0.28; if (d > 0) d = Math.min(d, Math.max(0, p.pot - o) + 0.4); const f = own ? TRAINS.find((t) => t[0] === c.train)![2] : [];
  p.r = p.r.map((v, i) => { const s = STATS[i], x = v + d - drift + (f.length ? (f.includes(s) ? 0.9 : -0.35) : 0) - (a > 30 && (s === 'spd' || s === 'jmp') ? 0.8 : 0) + r.gauss() * 0.6; return clamp(Math.floor(x + r.next()), 25, 99); });
  p.age++; if (p.pot > ovr(p) && p.age > 28) p.pot = ovr(p);
}
/** 成績のまとめの後。年を取り、契約が1年減る */
export function toSummer(c: Club) {
  if (c.phase !== 'sum') return; if (c.trust <= 0) { c.phase = 'fired'; return; }
  rand(c, (r) => {
    const own = new Set(c.sq[c.me]), low = levels(c).low, drift = clamp((level(c) - c.base) * 0.6, -1.5, 1.5); for (const p of Object.values(c.ps)) { grow(c, p, r, own.has(p.id), drift); delete p.no2; }
    for (const id of c.teams) for (const p of squadOf(c, id)) if (p.age >= 34 && r.next() < (p.age - 33) * 0.14 + (ovr(p) < low ? 0.25 : 0)) { leave(c, id, p.id); delete c.ps[p.id]; if (id === c.me) news(c, `${tag(p)}が引退しました（${p.age}歳）`); }
    for (const i of [...c.fa]) if (c.ps[i].age >= 34 || r.next() < 0.15) { c.fa = c.fa.filter((x) => x !== i); delete c.ps[i]; }
    c.mk = calibrate(c.teams.map((t) => squadOf(c, t)), cap(c)); c.exp = [];
    for (const id of c.teams) for (const p of squadOf(c, id)) if (--p.yrs <= 0) {
      if (id === c.me) { c.exp.push(p.id); continue; } const pay = round(market(c, p) * r.range(0.92, 1.1)); leave(c, id, p.id);
      if (payroll(c, id) + pay <= cap(c) * 1.02 && ovr(p) >= low && r.next() < 0.78) { p.sal = pay; p.yrs = 1 + Math.floor(r.next() * 4); c.sq[id].push(p.id); } else { p.sal = p.yrs = 0; c.fa.push(p.id); } }
  });
  c.phase = 'renew'; c.comp = null; c.book = {}; c.sum = null; c.built = null;
}
/** 契約更新で求める年俸 */
export const renewAsk = (c: Club, p: CP) => round(Math.max(minPay(c), market(c, p) * (1.06 - (c.trust - 50) * 0.002 + (hash(`${p.n}r${c.year}`) - 0.5) * 0.14)));
/** 契約が切れる選手も含めない、来季の年俸の合計 */
export const kept = (c: Club) => c.sq[c.me].filter((i) => !c.exp.includes(i)).reduce((s, i) => s + c.ps[i].sal, 0);
/** 自分の選手との更新は、上限を2割まで超えてもよい（超えた分に税） */
export function renew(c: Club, id: number, yrs: number): boolean { const p = c.ps[id]; if (c.phase !== 'renew' || !c.exp.includes(id)) return false; const pay = renewAsk(c, p); if (kept(c) + pay > cap(c) * HARD && pay > minPay(c) * 1.02) return false; p.sal = pay; p.yrs = clamp(yrs, 1, 4); c.exp = c.exp.filter((i) => i !== id); return true; }
export function toDraft(c: Club) {
  if (c.phase !== 'renew') return; for (const i of c.exp) { const p = c.ps[i]; leave(c, c.me, i); p.sal = p.yrs = 0; p.no2 = c.year + 1; c.fa.push(i); } c.exp = [];
  const n = c.teams.length;
  rand(c, (r) => {
    // 順番。前の年の弱いチームほど上位を引きやすい抽選を4つ、残りは弱い順
    const w = c.last?.length === n ? [...c.last].reverse() : [...c.teams].sort((a, b) => power(c, a) - power(c, b)), left = [...w], first: string[] = [];
    for (let i = 0; i < Math.min(4, n >> 1); i++) { const l = left.slice(0, (n >> 1) - i), ws = l.map((_, k) => l.length - k + 1); let x = r.next() * ws.reduce((a, b) => a + b, 0), k = 0; while ((x -= ws[k]) > 0 && k < l.length - 1) k++; first.push(...left.splice(k, 1)); }
    const v = levels(c), N = n * 2 + 6, pool = Array.from({ length: N }, (_, i) => { const q = i / N, age = 19 + Math.floor(r.next() * 4), o = v.mid + 2 - (v.mid - v.low + 9) * q ** 0.75 + r.gauss() * 2, pot = o + r.range(3, 9) + (1 - q) * 8 - (age - 19) * 1.2, p = make(c, r, o, age, Math.max(o, Math.min(99, pot))), s = (6 - c.fac.scout) * 1.1; p.e = [Math.round(r.gauss() * s * 0.6), Math.round(r.gauss() * s)]; return p.id; });
    c.draft = { order: [...first, ...left, ...w], pool, at: 0, log: [] };
  });
  c.phase = 'draft';
}
/** スカウトの見立て */
export const seen = (p: CP): [number, number] => { const o = Math.min(97, ovr(p) + (p.e?.[0] ?? 0)); return [o, clamp(p.pot + (p.e?.[1] ?? 0), o, 99)]; };
export const turn = (c: Club) => (c.draft && c.draft.at < c.draft.order.length ? c.draft.order[c.draft.at] : null);
export function draftPick(c: Club, id: number): boolean {
  const d = c.draft; if (!d || !d.pool.includes(id) || d.at >= d.order.length) return false; const p = c.ps[id], t = d.order[d.at], n = d.at++; d.pool = d.pool.filter((i) => i !== id); d.log.push([t, id]); delete p.e;
  p.sal = round(Math.max(minPay(c), cap(c) * 0.045 * Math.exp(-n / (c.teams.length * 0.5)))); p.yrs = 3; join(c, t, p); if (t === c.me) news(c, `ドラフト${n + 1}位で${tag(p)}を指名しました`); return true;
}
function cpuPick(c: Club) { const l = c.draft!.pool.map((i) => c.ps[i]), id = rand(c, (r) => l.map((p) => ({ p, v: ovr(p) * 0.4 + p.pot * 0.6 + r.gauss() * 2.2 })).sort((a, b) => b.v - a.v)[0].p.id); draftPick(c, id); }
/** 自分の番か終わりまで進める */
export function draftOn(c: Club) { while (turn(c) && turn(c) !== c.me) cpuPick(c); }
/** 見立ての一番よい選手を選ぶ */
export const draftBest = (c: Club) => c.draft!.pool.map((i) => c.ps[i]).sort((a, b) => seen(b)[0] * 0.4 + seen(b)[1] * 0.6 - seen(a)[0] * 0.4 - seen(a)[1] * 0.6);
export function toPre(c: Club) {
  if (c.phase !== 'draft' || turn(c)) return; for (const i of c.draft!.pool) { delete c.ps[i].e; c.fa.push(i); } c.draft = null; c.year++; c.phase = 'pre';
  rand(c, (r) => { for (const id of shuffle(c.teams.filter((t) => t !== c.me), r)) cpuFill(c, id, Math.min(MAX, Math.max(12, c.sq[id].length + 1)), r); while (c.fa.length < c.teams.length) freshFA(c, r); });
  const keep = c.fa.map((i) => c.ps[i]).sort((a, b) => ovr(b) + Math.max(0, b.pot - ovr(b)) * 0.4 - ovr(a) - Math.max(0, a.pot - ovr(a)) * 0.4), k = Math.max(24, c.teams.length * 2); for (const p of keep.slice(k)) delete c.ps[p.id]; c.fa = keep.slice(0, k).map((p) => p.id); setGoal(c);
}
/** 解任の後に声をかけてくれるチーム。弱い方から3つ */
export const offers = (c: Club) => c.teams.filter((t) => t !== c.me).sort((a, b) => power(c, a) - power(c, b)).slice(0, 3);
export function takeJob(c: Club, id: string) { if (c.phase !== 'fired' || !offers(c).includes(id)) return; arrange(c, c.me); c.me = id; c.trust = 45; c.fan = 42; c.cash = cap(c) * 0.25; c.fac = { arena: 1, gym: 1, scout: 1 }; c.phase = 'sum'; c.sum = null; news(c, '新しいチームに就任しました'); toSummer(c); }
export function checkClub(x: unknown): Club | null {
  const c = x as Club; try {
    const id = (v: string) => TEAMS.some((t) => t.id === v); if (c?.v !== 1 || !(c.lg in CAP) || !c.teams.every(id) || !c.teams.includes(c.me) || !['pre', 'season', 'sum', 'renew', 'draft', 'fired'].includes(c.phase) || ![c.year, c.rng, c.min, c.cash, c.fan, c.trust, c.goal, ...c.mk, c.base, ...Object.values(c.fac)].every(Number.isFinite)) return null;
    if (!Object.values(c.ps).every((p) => typeof p.n === 'string' && p.r.length === STATS.length && [...p.r, p.age, p.pot, p.sal, p.yrs, p.cm].every(Number.isFinite))) return null;
    if (![...Object.values(c.sq).flat(), ...c.fa, ...c.exp, ...(c.draft?.pool ?? [])].every((i) => c.ps[i]) || !c.teams.every((t) => Array.isArray(c.sq[t])) || (c.comp && !checkComp(c.comp, 'league')) || (c.phase === 'season' && !c.comp) || (c.phase === 'draft' && !c.draft) || !Array.isArray(c.hist) || !Array.isArray(c.news)) return null; return c;
  } catch { return null; }
}
