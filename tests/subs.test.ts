import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import { NetGame } from '../src/net/game.ts';
import { freeze, Match, thaw } from '../src/sim/match.ts';
import type { Opts, TeamId } from '../src/sim/types.ts';

const opts = (h: [boolean, boolean] = [true, false]): Opts => ({ teams: [TEAMS[0], TEAMS[1]], rules: 'NBA', minutes: 3, humans: h, skill: 'normal', seed: 5 });
const who = (m: Match, t: TeamId) => m.team(t).map((p) => p.who);
const run = (m: Match, ok: () => boolean, n = 30000) => { for (let i = 0; i < n && !ok(); i++) { m.step([null, null]); if (m.phase === 'break') m.nextPeriod(); } return ok(); };

describe('選手交代', () => {
  it('頼んだ選手が、次にボールが止まったときに入れ替わり、お知らせが出る', () => {
    const m = new Match(opts()); run(m, () => m.phase === 'live'); expect(m.orderSub(0, 1, 7)).toBe(true); expect(who(m, 0)).toContain(1);
    const seen: string[] = []; for (let i = 0; i < 9000 && !who(m, 0).includes(7); i++) { const was = m.phase; m.step([null, null]); if (who(m, 0).includes(7)) seen.push(was); }
    expect(seen).toHaveLength(1); expect(seen[0]).toBe('dead'); expect(m.ev.some((e) => e.type === 'sub' && e.out === 1 && e.in === 7)).toBe(true); expect(m.plan[0]).toEqual([]);
    expect(new Set(who(m, 0)).size).toBe(5); expect(m.team(0).find((p) => p.who === 7)!.info).toBe(TEAMS[0].players[7]);
  });
  it('できない交代は断り、同じ選手の予定は新しい方にする', () => {
    const m = new Match(opts()); m.out[0].push(8);
    for (const [a, b] of [[1, 2], [6, 7], [1, 8], [1, 99], [1, -1]]) expect(m.orderSub(0, a, b), `${a}-${b}`).toBe(false);
    m.orderSub(0, 1, 6); m.orderSub(0, 2, 7); m.orderSub(0, 1, 7); expect(m.plan[0]).toEqual([[1, 7]]); m.setManual(0, true); expect(m.plan[0]).toEqual([]);
  });
  it('自分で決めるときは、疲れても代えず、退場のときだけ代わる', () => {
    const auto = new Match(opts()), self = new Match(opts()); self.setManual(0, true); let a = false, tired = false;
    for (const m of [auto, self]) for (let i = 0; i < 12000; i++) { m.team(0).forEach((p) => { p.stamina = 0.2; }); m.step([null, null]); if (m.phase === 'break') m.nextPeriod(); if (who(m, 0).some((w) => w > 4)) { if (m === auto) a = true; else tired = true; } }
    expect([a, tired]).toEqual([true, false]);
    self.out[0].push(3); expect(run(self, () => !who(self, 0).includes(3))).toBe(true); expect(who(self, 0).filter((w) => w < 5)).toHaveLength(4);
  });
  it('コンピューター任せの試合では、自分で決める設定でも自動で代わる。途中保存でも予定が残る', () => {
    const m = new Match(opts([false, false])); m.setManual(0, true); m.team(0).forEach((p) => { p.stamina = 0.1; }); expect(run(m, () => who(m, 0).some((w) => w > 4))).toBe(true);
    const k = new Match(opts()); k.orderSub(0, 0, 9); const t = thaw(freeze(k)); expect([t.plan, t.manual]).toEqual([[[[0, 9]], []], [true, false]]);
  });
  it('オンラインでは、頼んだ側のチームだけに効き、おかしな内容は無視する', () => {
    const g = new NetGame(0, 1, opts([true, true])), ap = (by: TeamId, c: object) => (g as unknown as { apply: (b: TeamId, c: object) => void }).apply(by, c), h = g.hash();
    ap(1, { k: 'sub', o: 1.5, i: 7 }); ap(1, { k: 'sub', o: 'x', i: 7 }); ap(1, { k: 'sub', o: 1, i: 1e9 }); ap(1, { k: 'sub' }); expect(g.match.plan).toEqual([[], []]); expect(g.hash()).toBe(h);
    ap(1, { k: 'sub', o: 1, i: 7 }); expect(g.match.plan).toEqual([[], [[1, 7]]]); expect(g.match.manual).toEqual([false, true]); expect(g.hash()).not.toBe(h); ap(1, { k: 'man', v: false }); expect(g.match.plan[1]).toEqual([]);
  });
});
