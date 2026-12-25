import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import { alive, bracket, checkComp, day, finish, leaders, newComp, nextGame, report, result, roundRobin, skip, table, winner, wins, type Best, type Comp, type CompOpts } from '../src/modes/comp.ts';
import { packMatch, unpackMatch } from '../src/save.ts';
import { Match } from '../src/sim/match.ts';
import { emptyPad } from '../src/sim/pad.ts';
const ids = (n: number) => TEAMS.slice(0, n).map((t) => t.id);
const make = (o: Partial<CompOpts> & { n?: number } = {}) => newComp({ kind: 'cup', me: 'atl', teams: ids(o.n ?? 8), pool: 'NBA', best: 1, laps: 1, po: 0, min: 3, rule: 'NBA', seed: 5, seeded: false, ...o });
const boxes = (c: Comp, h: string, a: string) => new Match({ teams: [h, a].map((id) => TEAMS.find((t) => t.id === id)!) as never, rules: 'NBA', minutes: c.min, humans: [false, false], skill: 'normal', seed: 1 }).box;
describe('大会', () => {
  it('総当たり：全部の組が1回（2回戦なら本拠地を替えて2回）、1節に1試合まで', () => {
    for (const n of [4, 5, 8, 25, 30]) for (const laps of [1, 2] as const) {
      const l = roundRobin(ids(n), laps); expect(l).toHaveLength((n * (n - 1) / 2) * laps); expect(new Set(l.map((f) => `${f.h}-${f.a}`)).size).toBe(l.length); if (laps === 1) expect(new Set(l.map((f) => [f.h, f.a].sort().join())).size).toBe(l.length);
      for (let r = 0; r < Math.max(...l.map((f) => f.r)) + 1; r++) { const q = l.filter((f) => f.r === r).flatMap((f) => [f.h, f.a]); expect(new Set(q).size).toBe(q.length); }
    }
  });
  it('強さの順の組み合わせ：1位と2位は決勝まで当たらない', () => { const l = ids(16), b = bracket(l), at = (id: string) => b.findIndex((t) => t.a === id || t.b === id); expect(b[at(l[0])]).toMatchObject({ a: l[0], b: l[15] }); expect(at(l[0]) < 4).not.toBe(at(l[1]) < 4); expect(new Set(b.flatMap((t) => [t.a, t.b])).size).toBe(16); });
  it('トーナメントは最後まで進み、優勝が1チーム。何戦制でも勝ち数が合う', () => {
    for (const n of [4, 8, 16, 32]) for (const best of [1, 3, 5, 7] as Best[]) { const c = make({ n, teams: TEAMS.slice(0, n).map((t) => t.id), best, seed: n * best }); finish(c); expect(c.phase).toBe('done'); expect(c.ko.map((r) => r.length)).toEqual(Array.from({ length: Math.log2(n) }, (_, i) => n / 2 ** (i + 1))); for (const t of c.ko.flat()) expect(Math.max(...wins(t))).toBe((best + 1) / 2); expect(winner(c.ko.at(-1)![0], best)).toBe(c.champion); expect(c.mvp!.startsWith(`${c.champion}|`)).toBe(true); }
  });
  it('自分の試合の結果が入り、負けたら敗退。残りは進められる', () => {
    const c = make(), n = nextGame(c)!; const mine = n.home === 'atl'; report(c, mine ? [30, 40] : [40, 30], 0, boxes(c, n.home, n.away)); expect(alive(c)).toBe(false); expect(nextGame(c)).toBeNull(); expect(c.ko[0].every((t) => t.g.length === 1)).toBe(true); finish(c); expect(c.phase).toBe('done'); expect(result(c)).toBe('準々決勝敗退');
  });
  it('3戦2勝：本拠地が入れ替わり、2勝で次へ', () => { const c = make({ best: 3 }), h: string[] = []; for (let i = 0; i < 2; i++) { const n = nextGame(c)!; h.push(n.home); report(c, n.home === 'atl' ? [50, 40] : [40, 50], 0, boxes(c, n.home, n.away)); } expect(h[0]).not.toBe(h[1]); expect(c.ko).toHaveLength(2); expect(alive(c)).toBe(true); expect(c.ko[0].every((t) => winner(t, 3))).toBe(true); });
  it('リーグ戦：順位は勝率、直接対決、得失点差の順', () => {
    const c = make({ kind: 'league', n: 4, teams: ids(4) }), [a, b, x, y] = ids(4); const set = (h: string, w: string, s: [number, number]) => { const f = c.fix.find((q) => [q.h, q.a].includes(h) && [q.h, q.a].includes(w))!; f.g = { s: f.h === h ? s : [s[1], s[0]], ot: 0 }; };
    set(a, b, [50, 49]); set(b, x, [90, 40]); set(b, y, [90, 40]); set(x, a, [60, 40]); set(a, y, [50, 49]); set(x, y, [40, 60]);
    expect(table(c).map((r) => r.id)).toEqual([a, b, y, x]); // a と b は2勝1敗。得失点差は b が上だが、直接対決で a
  });
  it('リーグ戦は最後まで進み、プレーオフは上位だけ。奇数でも止まらない', () => {
    for (const [n, laps, po] of [[4, 2, 0], [5, 1, 2], [8, 1, 4], [25, 1, 8]] as const) { const c = make({ kind: 'league', n, teams: ids(n), laps, po, best: 3 }); for (let i = 0; i < 80 && c.phase === 'league'; i++) nextGame(c) ? skip(c) : day(c); const top = table(c).slice(0, po).map((r) => r.id); for (const r of table(c)) expect(r.w + r.l).toBe((n - 1) * laps); if (po) expect(c.ko[0].flatMap((t) => [t.a, t.b]).sort()).toEqual([...top].sort()); finish(c); expect(c.phase).toBe('done'); if (!po) expect(c.champion).toBe(table(c)[0].id); }
  });
  it('選手の得点の合計が、チームの得点と合う。強いチームがよく勝つ', () => {
    const c = make({ kind: 'league', n: 10, teams: ids(10) }); finish(c); const pts = Object.values(c.stats).reduce((s, v) => s + v[1], 0), all = c.fix.reduce((s, f) => s + f.g!.s[0] + f.g!.s[1], 0); expect(pts).toBeCloseTo(all, 3); expect(c.fix.every((f) => f.g!.s[0] !== f.g!.s[1])).toBe(true); expect(leaders(c, 1)[0].v).toBeGreaterThan(leaders(c, 1)[7].v);
    let top = 0; for (let s = 0; s < 60; s++) { const q = make({ teams: ['okc', ...TEAMS.filter((t) => t.league === 'NEXT').map((t) => t.id), ...ids(3)], me: 'okc', seed: s }); finish(q); if (!TEAMS.find((t) => t.id === q.champion)!.league.includes('NEXT')) top++; } expect(top).toBe(60);
  });
  it('保存して戻しても同じ続きになる。壊れたデータは受け付けない', () => { const c = make({ best: 3 }); skip(c); const d = checkComp(JSON.parse(JSON.stringify(c)), 'cup')!; finish(c); finish(d); expect(d).toEqual(c); expect(checkComp({ ...c, me: 'xxx' }, 'cup')).toBeNull(); expect(checkComp(c, 'league')).toBeNull(); expect(checkComp(null, 'cup')).toBeNull(); expect(checkComp({ v: 1 }, 'cup')).toBeNull(); });
  it('試合の途中を保存して、続きが同じ。名前は保存データに入らず、名簿が変われば使わない', () => {
    const m = new Match({ teams: [TEAMS[0], TEAMS[1]], rules: 'NBA', minutes: 3, humans: [true, false], skill: 'normal', seed: 3 }), go = (q: Match, n: number) => { for (let i = 0; i < n; i++) { q.step([{ ...emptyPad(), mx: Math.sin(i / 50) }, null]); q.ev = []; } }; go(m, 3000);
    const s = packMatch(m), real = TEAMS.map((t) => ({ ...t, name: '本物', players: t.players.map((p) => ({ ...p, name: `本物${p.no}`, key: p.name })) })), q = unpackMatch(s, real)!; expect(q.p[0].info.name).toContain('本物'); const again = packMatch(q); expect(again).toBe(s); expect(again).not.toContain('本物'); go(m, 2000); go(q, 2000); expect(packMatch(q)).toBe(packMatch(m));
    expect(unpackMatch(s, TEAMS.map((t) => ({ ...t, players: t.players.slice(1) })))).toBeNull(); expect(unpackMatch('{', TEAMS)).toBeNull();
  });
});
