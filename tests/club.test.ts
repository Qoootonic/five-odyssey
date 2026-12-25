import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import * as K from '../src/modes/club.ts';
import { withSquads } from '../src/modes/comp.ts';
import { Match } from '../src/sim/match.ts';
import { packMatch, unpackMatch } from '../src/save.ts';

const id = (l: string) => TEAMS.find((t) => t.league === l)!.id;
/** 人数の決まりだけ守って、夏を越す */
function summer(c: K.Club) {
  K.toSummer(c); if (c.phase === 'fired') K.takeJob(c, K.offers(c)[0]);
  for (const i of [...c.exp]) K.renew(c, i, 2); K.toDraft(c); K.draftOn(c); while (K.turn(c)) { K.draftPick(c, K.draftBest(c)[0].id); K.draftOn(c); } K.toPre(c);
  for (const i of [...c.fa]) if (c.sq[c.me].length < 12) K.sign(c, i, 2); while (c.sq[c.me].length > K.MAX) K.release(c, c.sq[c.me].at(-1)!); K.arrange(c, c.me);
}
const sane = (c: K.Club) => {
  const all = [...Object.values(c.sq).flat(), ...c.fa, ...(c.draft?.pool ?? [])]; expect(new Set(all).size).toBe(all.length); expect(new Set(all.map(String))).toEqual(new Set(Object.keys(c.ps)));
  for (const t of c.teams) { const n = K.squadOf(c, t).map((p) => p.no); expect(new Set(n).size).toBe(n.length); } expect(K.checkClub(JSON.parse(JSON.stringify(c)))).toEqual(JSON.parse(JSON.stringify(c)));
};
describe('経営モード', () => {
  it('どのリーグでも10年続けられ、選手がだぶったり消えたりしない', () => {
    for (const [l, n] of [['NBA', 30], ['PREMIER', 16], ['ONE', 8], ['NEXT', 8]] as const) {
      const c = K.newClub({ me: id(l), n, min: 3, seed: 5 }), base = c.base;
      for (let y = 1; y <= 10; y++) { sane(c); expect(c.year).toBe(y); expect(K.startSeason(c, n === 8 ? 2 : 1), K.cannotStart(c)).toBe(true); for (const t of c.teams) { expect(c.sq[t].length).toBeGreaterThanOrEqual(K.MIN); expect(c.sq[t].length).toBeLessThanOrEqual(K.MAX); if (t !== c.me) expect(K.payroll(c, t)).toBeLessThan(K.cap(c) * 1.15); }
        K.rush(c, true); expect(c.comp!.phase).toBe('ko'); K.rush(c, false); expect(c.phase).toBe('sum'); expect(c.hist[0].w + c.hist[0].l).toBe((n - 1) * (n === 8 ? 2 : 1)); summer(c); }
      const o = c.teams.flatMap((t) => K.squadOf(c, t).map(K.ovr).sort((a, b) => b - a).slice(0, 10)), avg = o.reduce((a, b) => a + b, 0) / o.length; expect(Math.abs(avg - base)).toBeLessThan(3);
    }
  });
  it('お金の動きは、内訳の合計と手持ちが合う', () => {
    const c = K.newClub({ me: id('NBA'), n: 8, min: 3, seed: 9 }), at = c.cash; K.startSeason(c, 2); const pay = K.payroll(c); K.rush(c, false);
    expect(c.cash - at).toBeCloseTo(Object.values(c.book).reduce((a, b) => a + b, 0), 1); expect(-c.book['選手の年俸']).toBeCloseTo(pay, 0); expect(c.book['入場料とグッズ']).toBeGreaterThan(0);
  });
  it('年俸の上限を超える契約と交換はできない', () => {
    const c = K.newClub({ me: id('NBA'), n: 8, min: 3, seed: 3 }), l = K.squadOf(c, c.me); l[0].sal = K.cap(c); const p = c.fa.map((i) => c.ps[i]).sort((a, b) => K.ovr(b) - K.ovr(a))[0]; p.r = p.r.map(() => 90); c.sq[c.me].length = 11;
    expect(K.whyNot(c, p)).toContain('上限'); expect(K.sign(c, p.id, 2)).toBe(false); expect(c.fa).toContain(p.id);
    const you = c.teams[1], star = K.squadOf(c, you).sort((a, b) => b.sal - a.sal)[0], low = K.squadOf(c, c.me).sort((a, b) => a.sal - b.sal)[0]; expect(K.judge(c, you, [low.id], [star.id]).ok).toBe(false); expect(K.trade(c, you, [low.id], [star.id])).toBe(false);
  });
  it('相手に得がある交換は成立し、選手が入れ替わる', () => {
    const c = K.newClub({ me: id('NBA'), n: 8, min: 3, seed: 4 }), you = c.teams[1]; let done = false;
    for (const a of K.squadOf(c, c.me)) for (const b of K.squadOf(c, you)) if (!done && K.judge(c, you, [a.id], [b.id]).ok) { expect(K.value(c, a)).toBeGreaterThan(K.value(c, b)); done = K.trade(c, you, [a.id], [b.id]); expect(c.sq[you]).toContain(a.id); expect(c.sq[c.me]).toContain(b.id); }
    expect(done).toBe(true); sane(c);
  });
  it('交換を繰り返しても、ただでは強くならない', () => {
    const c = K.newClub({ me: id('NBA'), n: 8, min: 3, seed: 6 }), V = () => K.squadOf(c, c.me).reduce((s, p) => s + K.value(c, p), 0), at = V(); let n = 0;
    for (let k = 0; k < 3; k++) for (const you of c.teams.slice(1)) for (const a of [...c.sq[c.me]]) for (const b of [...c.sq[you]]) if (n < 40 && c.sq[c.me].includes(a) && c.sq[you].includes(b) && K.ovr(c.ps[b]) >= K.ovr(c.ps[a]) && K.trade(c, you, [a], [b])) n++;
    expect(V()).toBeLessThanOrEqual(at);
  });
  it('練習場がよいほど、若い選手が伸びる', () => {
    const run = (g: number) => { let s = 0; for (let k = 0; k < 6; k++) { const c = K.newClub({ me: id('NBA'), n: 8, min: 3, seed: 20 + k }); c.fac.gym = g; for (const p of K.squadOf(c, c.me)) { p.age = 25; p.pot = 99; p.yrs = 4; } const at = K.squadOf(c, c.me).reduce((q, p) => q + K.ovr(p), 0); K.startSeason(c); K.rush(c, false); K.toSummer(c); s += K.squadOf(c, c.me).reduce((q, p) => q + K.ovr(p), 0) - at; } return s; }; expect(run(5)).toBeGreaterThan(run(1) + 30);
  });
  it('移籍した選手の入ったチームで試合をして、途中から続けられる', () => {
    const c = K.newClub({ me: id('NBA'), n: 8, min: 3, seed: 8 }); c.sq[c.me].splice(8); for (const i of [...c.fa]) if (c.sq[c.me].length < 11) K.sign(c, i, 1); K.startSeason(c); const g = K.next(c)!, base = c.teams.map((t) => K.teamData(c, t, TEAMS)), T = (t: string) => base.find((x) => x.id === t)!;
    const m = new Match({ teams: [T(c.me), T(g.home === c.me ? g.away : g.home)], humans: [false, false], rules: 'NBA', minutes: 1, skill: 'normal', seed: 3 }); for (let i = 0; i < 1200; i++) { m.step([null, null]); m.ev = []; } const m2 = unpackMatch(packMatch(m), base)!; expect(m2.p.map((p) => p.info.name)).toEqual(m.p.map((p) => p.info.name));
    for (let i = 0; i < 90000 && m.phase !== 'over'; i++) { if (m.phase === 'break') m.nextPeriod(); m.step([null, null]); m.ev = []; } const h = g.home === c.me; K.reportGame(c, h ? [m.score[0], m.score[1]] : [m.score[1], m.score[0]], 0, h ? m.box : [m.box[1], m.box[0]]); expect(K.mine(c)).toHaveLength(1); expect(K.mine(c)[0].s).toEqual(m.score); expect(Object.keys(c.comp!.stats).some((k) => k.startsWith(`${c.me}|`))).toBe(true);
  });
  it('名簿の差し替えは、終われば元に戻る', () => { expect(() => withSquads(() => { throw new Error('x'); }, () => { throw new Error('y'); })).toThrow('y'); });
  it('壊れた保存は読み込まない', () => { const c = K.newClub({ me: id('ONE'), n: 8, min: 3, seed: 1 }); for (const f of [(x: any) => { x.ps = {}; }, (x: any) => { x.me = 'zz'; }, (x: any) => { x.cash = null; }, (x: any) => { x.phase = 'season'; }]) { const d = JSON.parse(JSON.stringify(c)); f(d); expect(K.checkClub(d)).toBeNull(); } expect(K.checkClub(null)).toBeNull(); });
});
