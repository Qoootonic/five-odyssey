import { TEAMS } from '../data/teams.ts';
import type { RuleId } from '../sim/rules.ts';
import { stat, teamPower } from '../sim/match.ts';
import type { Box, PlayerData, TeamData } from '../sim/types.ts';
import { clamp, Rng } from '../sim/util.ts';

/** トーナメントとリーグ戦。チームは id だけで持ち、画面から切り離してある */
export type CompKind = 'cup' | 'league';
export type PoolId = 'NBA' | 'PREMIER' | 'ONE' | 'B' | 'ALL';
export const POOLS: [PoolId, string][] = [['NBA', 'NBA'], ['PREMIER', 'B.PREMIER'], ['ONE', 'B.ONE'], ['B', 'Bリーグ全部'], ['ALL', 'すべて混ぜる']];
export const inPool = (t: TeamData, p: PoolId) => p === 'ALL' || (p === 'B' ? t.league !== 'NBA' : t.league === p);
export type Best = 1 | 3 | 5 | 7;
/** 得点。延長の回数も持つ */
export interface Game { s: [number, number]; ot: number }
export interface Fix { r: number; h: string; a: string; g?: Game }
/** 勝ち抜きの1組。s は a が先。a が組み合わせの上側（強い方）で、先に自分のコートを使う */
export interface Tie { a: string; b: string; g: Game[] }
export interface Comp {
  v: 1; kind: CompKind; me: string; teams: string[]; pool: PoolId; best: Best; laps: 1 | 2; /** リーグ戦の後のプレーオフに出るチーム数 */ po: 0 | 2 | 4 | 8;
  min: number; rule: RuleId; seed: number; rng: number;
  phase: 'league' | 'ko' | 'done'; round: number; fix: Fix[]; ko: Tie[][];
  /** 選手ごとの合計。鍵は「チーム|似た名前」。試合数、得点、リバウンド、アシスト、スティール、ブロック、3点、出来 */ stats: Record<string, number[]>;
  champion: string | null; mvp: string | null;
}
export interface CompOpts { kind: CompKind; me: string; teams: string[]; pool: PoolId; best: Best; laps: 1 | 2; po: 0 | 2 | 4 | 8; min: number; rule: RuleId; seed: number; /** 組み合わせを強さの順で決める */ seeded: boolean }
/** 経営モードの間だけ使う名簿。ふだんは元のチームの名簿 */
let squads: ((id: string) => PlayerData[]) | null = null;
export function withSquads<X>(get: (id: string) => PlayerData[], f: () => X): X { const old = squads; squads = get; try { return f(); } finally { squads = old; } }
const T = (id: string): { players: PlayerData[] } => (squads ? { players: squads(id) } : TEAMS.find((t) => t.id === id)!);
const power = new Map<string, number>(); const pow = (id: string) => { if (squads) return teamPower(squads(id)); let p = power.get(id); if (p === undefined) power.set(id, p = teamPower(T(id).players)); return p; };
export const wins = (t: Tie): [number, number] => t.g.reduce((w, g) => { w[g.s[0] > g.s[1] ? 0 : 1]++; return w; }, [0, 0] as [number, number]);
export const winner = (t: Tie, best: Best) => { const w = wins(t), n = (best + 1) / 2; return w[0] >= n ? t.a : w[1] >= n ? t.b : null; };
/** シリーズの何試合目を、上側のチームのコートで行うか */
const HOME: Record<Best, string> = { 1: 'H', 3: 'HAH', 5: 'HHAAH', 7: 'HHAAHAH' };
export const roundName = (c: Comp, r: number) => { const n = c.ko[0].length * 2 / 2 ** r; return n === 2 ? '決勝' : n === 4 ? '準決勝' : n === 8 ? '準々決勝' : `${r + 1}回戦`; };
/** 総当たり。どの節でも1チーム1試合まで。奇数なら、1チームずつ休む */
export function roundRobin(ids: string[], laps: 1 | 2): Fix[] {
  const l: (string | null)[] = [...ids]; if (l.length % 2) l.push(null); const n = l.length, out: Fix[] = [];
  for (let lap = 0; lap < laps; lap++) { let c = [...l]; for (let r = 0; r < n - 1; r++) { for (let i = 0; i < n / 2; i++) { const x = c[i], y = c[n - 1 - i]; if (!x || !y) continue; const flip = (i ? i % 2 : r % 2) !== lap; out.push({ r: lap * (n - 1) + r, h: flip ? y : x, a: flip ? x : y }); } c = [c[0], c[n - 1], ...c.slice(1, n - 1)]; } }
  return out;
}
/** 強い順の並びを、強い同士が後で当たる組み合わせにする */
export function bracket(ids: string[]): Tie[] {
  let o = [0]; while (o.length < ids.length) { const n = o.length * 2; o = o.flatMap((i, k) => (k % 2 ? [n - 1 - i, i] : [i, n - 1 - i])); }
  return Array.from({ length: ids.length / 2 }, (_, i) => { const [x, y] = [o[i * 2], o[i * 2 + 1]].sort((a, b) => a - b); return { a: ids[x], b: ids[y], g: [] }; });
}
export function newComp(o: CompOpts): Comp {
  const rng = new Rng(o.seed), l = [...o.teams]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  if (o.kind === 'cup' && o.seeded) l.sort((a, b) => pow(b) - pow(a));
  const cup = o.kind === 'cup';
  return { v: 1, kind: o.kind, me: o.me, teams: l, pool: o.pool, best: o.best, laps: o.laps, po: cup ? 0 : o.po, min: o.min, rule: o.rule, seed: o.seed, rng: rng.s, phase: cup ? 'ko' : 'league', round: 0, fix: cup ? [] : roundRobin(l, o.laps), ko: cup ? [bracket(l)] : [], stats: {}, champion: null, mvp: null };
}

// ───────── 順位
export interface Row { id: string; w: number; l: number; pf: number; pa: number; pct: number }
/** 勝率 → 並んだチーム同士の勝率 → 得失点差 → 総得点 → 抽選 */
export function table(c: Comp): Row[] {
  const m = new Map(c.teams.map((id) => [id, { id, w: 0, l: 0, pf: 0, pa: 0, pct: 0 } as Row])), done = c.fix.filter((f) => f.g);
  for (const f of done) { const [x, y] = f.g!.s, h = m.get(f.h)!, a = m.get(f.a)!; h.pf += x; h.pa += y; a.pf += y; a.pa += x; if (x > y) { h.w++; a.l++; } else { a.w++; h.l++; } }
  const rows = [...m.values()]; for (const r of rows) r.pct = r.w + r.l ? r.w / (r.w + r.l) : 0;
  const lot = (id: string) => { let h = c.seed >>> 0; for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
  const groups = new Map<number, Row[]>(); for (const r of rows) { const k = Math.round(r.pct * 1e6); groups.set(k, [...(groups.get(k) ?? []), r]); }
  return [...groups].sort((a, b) => b[0] - a[0]).flatMap(([, g]) => {
    const ids = new Set(g.map((r) => r.id)), hh = new Map(g.map((r) => { const l = done.filter((f) => ids.has(f.h) && ids.has(f.a) && (f.h === r.id || f.a === r.id)), w = l.filter((f) => (f.g!.s[0] > f.g!.s[1]) === (f.h === r.id)).length; return [r.id, l.length ? w / l.length : 0.5]; }));
    return g.sort((a, b) => hh.get(b.id)! - hh.get(a.id)! || b.pf - b.pa - (a.pf - a.pa) || b.pf - a.pf || lot(a.id) - lot(b.id));
  });
}

// ───────── 進行
/** 次に行う自分の試合。ないとき（休み、敗退、終了）は null */
export function nextGame(c: Comp): { home: string; away: string; name: string; note: string } | null {
  if (c.phase === 'league') { const f = c.fix.find((q) => q.r === c.round && !q.g && (q.h === c.me || q.a === c.me)); return f ? { home: f.h, away: f.a, name: `第${c.round + 1}節`, note: `全${rounds(c)}節` } : null; }
  if (c.phase !== 'ko') return null;
  const t = c.ko.at(-1)!.find((q) => (q.a === c.me || q.b === c.me) && !winner(q, c.best)); if (!t) return null;
  const up = HOME[c.best][t.g.length] === 'H', w = wins(t), mine = t.a === c.me ? w : [w[1], w[0]];
  return { home: up ? t.a : t.b, away: up ? t.b : t.a, name: roundName(c, c.ko.length - 1), note: c.best > 1 ? `第${t.g.length + 1}戦　${mine[0]}勝${mine[1]}敗（${(c.best + 1) / 2}勝で勝ち抜け）` : '' };
}
export const rounds = (c: Comp) => c.fix.reduce((m, f) => Math.max(m, f.r + 1), 0);
/** 自分がまだ勝ち残っているか */
export const alive = (c: Comp) => c.phase === 'league' || (c.phase === 'ko' && c.ko.at(-1)!.some((t) => (t.a === c.me || t.b === c.me) && winner(t, c.best) !== (t.a === c.me ? t.b : t.a)));
/** 自分の試合の結果を入れ、同じ日のほかの試合も終わらせる。s はホームが先 */
export function report(c: Comp, s: [number, number], ot: number, box: [Box[], Box[]]) {
  const n = nextGame(c); if (!n) return; put(c, n.home, n.away, { s, ot }); addBox(c, n.home, box[0]); addBox(c, n.away, box[1]); day(c);
}
/** 自分の試合も含めて、1日分を自動で決める */
export function day(c: Comp) {
  const rng = new Rng(c.rng);
  if (c.phase === 'league') for (const f of c.fix) { if (f.r === c.round && !f.g) f.g = auto(c, f.h, f.a, rng); }
  else if (c.phase === 'ko') { const l = c.ko.at(-1)!, n = Math.max(1, ...l.filter((t) => t.a === c.me || t.b === c.me).map((t) => t.g.length)), own = l.some((t) => t.a === c.me || t.b === c.me);
    for (const t of l) { const upto = own ? n : Math.min(...l.filter((q) => !winner(q, c.best)).map((q) => q.g.length)) + 1; while (!winner(t, c.best) && t.g.length < upto) one(c, t, rng); }
    // 自分の組が先に終わったら、残りもまとめて終わらせる
    if (own && l.every((t) => (t.a !== c.me && t.b !== c.me) || winner(t, c.best))) for (const t of l) while (!winner(t, c.best)) one(c, t, rng); }
  c.rng = rng.s; advance(c);
}
/** 自分の試合だけを自動で決めてから、1日分を進める */
export function skip(c: Comp) { const n = nextGame(c); if (n) { const rng = new Rng(c.rng); const g = auto(c, n.home, n.away, rng); c.rng = rng.s; put(c, n.home, n.away, g); } day(c); }
/** 最後まで自動で進める */
export function finish(c: Comp) { for (let i = 0; i < 400 && c.phase !== 'done'; i++) skip(c); }
function one(c: Comp, t: Tie, rng: Rng) { const up = HOME[c.best][t.g.length] === 'H', g = auto(c, up ? t.a : t.b, up ? t.b : t.a, rng); t.g.push(up ? g : { s: [g.s[1], g.s[0]], ot: g.ot }); }
function put(c: Comp, home: string, away: string, g: Game) {
  if (c.phase === 'league') { c.fix.find((f) => f.r === c.round && f.h === home && f.a === away)!.g = g; return; }
  const t = c.ko.at(-1)!.find((q) => q.a === c.me || q.b === c.me)!; t.g.push(t.a === home ? g : { s: [g.s[1], g.s[0]], ot: g.ot });
}
function advance(c: Comp) {
  if (c.phase === 'league') {
    if (c.fix.some((f) => f.r === c.round && !f.g)) return; if (++c.round < rounds(c)) return;
    const l = table(c); if (c.po) { c.phase = 'ko'; c.ko = [bracket(l.slice(0, c.po).map((r) => r.id))]; } else end(c, l[0].id); return;
  }
  if (c.phase !== 'ko') return; const l = c.ko.at(-1)!, w = l.map((t) => winner(t, c.best)); if (w.some((x) => !x)) return;
  if (w.length === 1) { end(c, w[0]!); return; }
  const place = new Map((c.kind === 'league' ? table(c).map((r) => r.id) : c.teams).map((id, i) => [id, i]));
  c.ko.push(Array.from({ length: w.length / 2 }, (_, i) => { const [a, b] = [w[i * 2]!, w[i * 2 + 1]!].sort((x, y) => place.get(x)! - place.get(y)!); return { a, b, g: [] }; }));
}
function end(c: Comp, id: string) { c.phase = 'done'; c.champion = id; c.mvp = Object.entries(c.stats).filter(([k]) => k.startsWith(`${id}|`)).sort((a, b) => b[1][7] - a[1][7])[0]?.[0] ?? null; }

// ───────── ほかの試合（コンピュータ同士の試合を測った、強さの差と得点の関係から作る）
function auto(c: Comp, h: string, a: string, rng: Rng): Game {
  const k = c.min, long = clamp((k - 3) / 9, 0, 1), pace = (12.8 - 3.7 * long) * k + clamp(rng.gauss(), -2, 2) * 3.5 * k ** 0.45, d = (pow(h) - pow(a)) * 0.47 * k * (1 - 0.5 * long) + 0.5 * k ** 0.5 + clamp(rng.gauss(), -2, 2) * 6.8 * k ** 0.5 * (1 - 0.25 * long); let ot = 0;
  let s: [number, number] = [Math.max(Math.round(5 * k), Math.round(pace + d / 2)), Math.max(Math.round(5 * k), Math.round(pace - d / 2))];
  while (s[0] === s[1]) { ot++; const p = () => Math.max(0, Math.round(5 * Math.max(1, k * 0.42) + rng.gauss() * 3)); s = [s[0] + p(), s[1] + p()]; }
  tally(c, h, s[0], rng); tally(c, a, s[1], rng); return { s, ot };
}
/** 得点を選手に割り振る */
function tally(c: Comp, id: string, pts: number, rng: Rng) {
  const l = T(id).players.slice(0, 9), n = l.length, B = Array.from({ length: n }, () => [1, 0, 0, 0, 0, 0, 0, 0]), use = (i: number) => (i < 5 ? 1 : 0.42);
  const pick = (w: number[]) => { let r = rng.next() * w.reduce((x, y) => x + y, 0); for (let i = 0; i < w.length; i++) if ((r -= w[i]) <= 0) return i; return w.length - 1; }, form = l.map(() => 0.75 + rng.next() * 0.5);
  const score = l.map((p, i) => use(i) * form[i] * Math.exp((stat(p, 'ins') + stat(p, 'mid') + stat(p, 'tri') * 0.6) / 32)), W = (k: 'reb' | 'pas' | 'stl' | 'blk', e: number) => l.map((p, i) => use(i) * Math.exp(stat(p, k) / e));
  for (let left = pts; left > 0;) { const i = pick(score), three = left >= 3 && rng.next() < 0.36 * clamp((stat(l[i], 'tri') - 45) / 35, 0, 1.3), v = left === 1 || rng.next() < 0.14 ? 1 : three ? 3 : 2; B[i][1] += v; if (v === 3) B[i][6]++; left -= v; }
  const deal = (at: number, m: number, w: number[]) => { const N = Math.max(0, Math.round(m * c.min / 12 * (1.3 - 0.3 * clamp((c.min - 3) / 9, 0, 1)) * (0.85 + rng.next() * 0.3))); for (let i = 0; i < N; i++) B[pick(w)][at]++; };
  deal(2, 42, W('reb', 19)); deal(3, 24, W('pas', 11)); deal(4, 11, W('stl', 14)); deal(5, 8, W('blk', 13));
  l.forEach((p, i) => plus(c, id, p.key ?? p.name, B[i]));
}
const eff = (b: number[]) => b[1] + b[2] * 1.1 + b[3] * 1.4 + (b[4] + b[5]) * 2;
function plus(c: Comp, id: string, name: string, b: number[]) { b[7] = eff(b); const k = `${id}|${name}`, o = c.stats[k]; c.stats[k] = o ? o.map((v, i) => Math.round((v + b[i]) * 10) / 10) : b.map((v) => Math.round(v * 10) / 10); }
function addBox(c: Comp, id: string, l: Box[]) { l.forEach((b, i) => { const p = T(id).players[i]; if (p && b.min > 0) plus(c, id, p.key ?? p.name, [1, b.pts, b.or + b.dr, b.ast, b.stl, b.blk, b.tpm, 0]); }); }
/** 1試合の平均の上位。出場がチームの試合の半分に届かない選手は入れない */
export function leaders(c: Comp, at: number, n = 8): { team: string; name: string; v: number; gp: number }[] {
  const played = new Map<string, number>(), add = (id: string, k = 1) => played.set(id, (played.get(id) ?? 0) + k); for (const f of c.fix) if (f.g) { add(f.h); add(f.a); } for (const r of c.ko) for (const t of r) { add(t.a, t.g.length); add(t.b, t.g.length); }
  return Object.entries(c.stats).map(([k, s]) => { const i = k.indexOf('|'); return { team: k.slice(0, i), name: k.slice(i + 1), v: s[at] / s[0], gp: s[0] }; }).filter((p) => p.gp * 2 >= (played.get(p.team) ?? 0)).sort((a, b) => b.v - a.v || b.gp - a.gp).slice(0, n);
}
/** 自分の最終成績 */
export function result(c: Comp): string {
  if (c.champion === c.me) return '優勝'; const at = c.ko.findIndex((r) => r.some((t) => (t.a === c.me && winner(t, c.best) === t.b) || (t.b === c.me && winner(t, c.best) === t.a)));
  if (at >= 0) return roundName(c, at) === '決勝' ? '準優勝' : `${roundName(c, at)}敗退`; return `${table(c).findIndex((r) => r.id === c.me) + 1}位`;
}
/** 保存データの形を確かめる */
export function checkComp(x: unknown, kind: CompKind): Comp | null {
  const c = x as Comp, id = (v: unknown) => typeof v === 'string' && TEAMS.some((t) => t.id === v), g = (q: Game | undefined) => !q || (Array.isArray(q.s) && q.s.length === 2 && q.s.every(Number.isFinite) && Number.isFinite(q.ot));
  try {
    if (c?.v !== 1 || c.kind !== kind || !id(c.me) || !c.teams.every(id) || !c.teams.includes(c.me) || ![1, 3, 5, 7].includes(c.best) || ![c.min, c.seed, c.rng, c.round].every(Number.isFinite) || !(c.min > 0) || !['NBA', 'FIBA'].includes(c.rule) || !['league', 'ko', 'done'].includes(c.phase)) return null;
    if (!c.fix.every((f) => id(f.h) && id(f.a) && Number.isFinite(f.r) && g(f.g)) || !c.ko.every((r) => r.length && r.every((t) => id(t.a) && id(t.b) && t.g.every((q) => g(q) && q)))) return null;
    if ((c.phase === 'ko' && !c.ko.length) || (c.champion !== null && !id(c.champion)) || !Object.entries(c.stats).every(([k, s]) => k.includes('|') && s.length === 8 && s.every(Number.isFinite))) return null; return c;
  } catch { return null; }
}
