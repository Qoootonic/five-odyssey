import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import { freeze, Match, thaw } from '../src/sim/match.ts';

const make = (seed: number, rules: 'NBA' | 'FIBA' = 'NBA') => new Match({ teams: [TEAMS[0], TEAMS[1]], rules, minutes: 3, humans: [false, false], skill: 'normal', seed });
const each = (m: Match, f: () => void) => { for (let i = 0; i < 90000 && m.phase !== 'over'; i++) { m.step([null, null]); if (m.phase === 'break') m.nextPeriod(); f(); } };

describe('手とボールの一体感', () => {
  it('スローインの前に、ボールが宙に浮いたり、ひとりでに動いたりしない', () => {
    for (const [s, r] of [[3, 'NBA'], [4, 'FIBA']] as const) {
      const m = make(s, r); let n = 0, slow = 0; each(m, () => {
        const b = m.ball; if (m.phase !== 'inbound') return; slow = Math.max(slow, b.owner < 0 ? m.pt : 0);
        if (b.st !== 'dead') return; n++; expect(m.carry).toBeGreaterThanOrEqual(0); const p = m.p[m.carry]; expect(Math.hypot(b.x - p.x, b.z - p.z)).toBeLessThan(0.75);
      });
      expect(m.phase).toBe('over'); expect(n).toBeGreaterThan(200); expect(slow).toBeLessThan(4.5); // 時間切れで置き直すことがない
    }
  });
  it('パスは両手に収めてから出て、受け手の手元に届く', () => {
    const m = make(6); let was = { st: '', owner: -1, dribble: false }, out = 0, got = 0; each(m, () => {
      const b = m.ball;
      if (was.st === 'held' && b.st === 'pass') { out++; expect(was.dribble).toBe(false); }
      if (was.st === 'pass' && b.st === 'held' && b.owner === b.to) { const p = m.p[b.owner]; got++; expect(Math.hypot(b.x - p.x, b.z - p.z)).toBeLessThan(0.6); expect(b.y - p.y).toBeLessThan(m.reach(p) * 0.6); }
      was = { st: b.st, owner: b.owner, dribble: b.dribble };
    });
    expect(out).toBeGreaterThan(80); expect(got).toBeGreaterThan(40);
  });
  it('振りかぶっている途中で保存しても、同じパスが出る', () => {
    const a = make(7); while (!a.wind) a.step([null, null]); const b = thaw(freeze(a));
    for (let i = 0; i < 300; i++) { a.step([null, null]); b.step([null, null]); } expect([b.ball.x, b.ball.z, b.p[3].x]).toEqual([a.ball.x, a.ball.z, a.p[3].x]);
  });
});
