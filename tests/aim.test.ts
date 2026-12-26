import { expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import { Match } from '../src/sim/match.ts';
import { emptyPad } from '../src/sim/pad.ts';

it('パスの狙いは、スティックの向きより先に使う', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], rules: 'NBA', minutes: 3, humans: [true, false], skill: 'normal', seed: 1 }), p = m.p[0]; for (const q of m.p) { q.x = 20; q.z = 9; }
  p.x = p.z = 0; Object.assign(m.p[1], { x: 5, z: 0 }); Object.assign(m.p[2], { x: -5, z: 0 }); Object.assign(m.p[3], { x: 0, z: 5 }); Object.assign(m.p[4], { x: 0, z: -5 });
  const to = (d: object) => m.target(p, { ...emptyPad(), ...d })?.id;
  expect([to({ mx: 1 }), to({ mx: -1 }), to({ mz: 1 }), to({ mz: -1 })]).toEqual([1, 2, 3, 4]); expect([to({ mx: 1, ax: -1 }), to({ mx: 1, az: 1 }), to({ mx: -1, az: -1 })]).toEqual([2, 3, 4]);
});
