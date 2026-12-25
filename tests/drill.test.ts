import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import { Drill, DRILLS, type DrillId } from '../src/modes/drill.ts';
import { DT, T_IDEAL } from '../src/sim/match.ts';
import { emptyPad, type Pad } from '../src/sim/pad.ts';
const hyp = Math.hypot;
const make = (id: DrillId, seed = 1, who = 0, team = 0) => new Drill(DRILLS.find((d) => d.id === id)!, [TEAMS[team], TEAMS[team + 1]], who, 'normal', seed);
/** 上手な人のまね */
const bot = (d: Drill): Pad => {
  const m = d.m, p = m.p[m.ctrl[0]], b = m.ball, q = m.p[1], pad = emptyPad(), k = d.marks[0]; const to = (x: number, z: number, dash = false) => { const l = hyp(x - p.x, z - p.z); if (l > 0.1) { pad.mx = (x - p.x) / l; pad.mz = (z - p.z) / l; } pad.dash = dash; };
  switch (d.def.id) {
    case 'dribble': if (k) to(k.x, k.z); break;
    case 'cross': { const near = hyp(q.x - p.x, q.z - p.z) < 1.7 && q.x > p.x - 0.1 && q.st !== 'stagger', side = d.tries % 2 ? 1 : -1; if (near) { pad.mx = 0.45; pad.mz = 0.9 * (Math.abs(p.z) > 3 ? -Math.sign(p.z) : side); pad.dash = true; pad.move = !m.prev[0].move && p.cool <= 0; } else to(k.x, k.z, true); break; }
    case 'pass': { const t = m.p[d.at]; if (b.owner === p.id) { to(t.x, t.z); pad.pass = !m.prev[0].pass; } break; }
    case 'mid': case 'three': pad.shoot = p.st === 'run' ? b.owner === 0 && !m.prev[0].shoot : p.t < T_IDEAL - DT; break;
    case 'ft': pad.shoot = p.st !== 'ftshot' ? m.pt > 0.6 && b.st === 'held' : p.t < T_IDEAL - DT; break;
    case 'drive': to(m.rimX(0), 0, true); pad.shoot = m.rimD(p, 0) < 3.2; break;
    case 'steal': to(q.x, q.z); pad.move = !m.prev[0].move && hyp(q.x - p.x, q.z - p.z) < 1.2; break;
    case 'contest': pad.shoot = q.st === 'jumper' && q.t > 0.18; break;
    case 'rebound': { const T = Math.max(0, (b.vy + Math.sqrt(b.vy ** 2 + 19.6 * Math.max(0, b.y - 1.9))) / 9.8); to(b.x + b.vx * T, b.z + b.vz * T, true); pad.shoot = b.vy < 0 && b.y < 3.4 && b.y > 2.4; break; }
    case 'stop': pad.lob = true; pad.shoot = ['jumper', 'layup', 'dunk'].includes(q.st) && q.t > 0.15; break;
    default:
  } return pad;
};
const play = (d: Drill, sec: number, f = bot) => { for (let i = 0; i < sec * 60 && !d.clear; i++) { d.m.step([f(d), null]); d.step(d.m.ev); d.m.ev = []; for (const p of d.m.p) if (!Number.isFinite(p.x + p.z)) throw new Error('NaN'); } return d; };
describe('練習', () => {
  for (const def of DRILLS) if (def.check) it(`${def.name}：正しく操作すれば終わり、何もしなければ終わらない`, () => {
    const l = [1, 2, 3, 4].map((s) => play(make(def.id, s, s, s * 20), 240)); expect(l.map((d) => d.clear), l.map((d) => `${d.count}/${d.tries}`).join(' ')).toEqual([true, true, true, true]);
    const idle = play(make(def.id, 9), 60, emptyPad); if (!['stop', 'rebound', 'contest'].includes(def.id)) expect(idle.count).toBe(0); expect(idle.m.p[0].info.name).toBe(TEAMS[0].players[0].name);
  });
  it('選んだ選手で始まり、同じ選手が2人にならない', () => { const d = make('pass', 1, 3), l = d.m.team(0).map((p) => p.info.name); expect(l[0]).toBe(TEAMS[0].players[3].name); expect(new Set(l).size).toBe(5); const e = make('free', 1, 7); expect(e.m.p[0].info.name).toBe(TEAMS[0].players[7].name); play(e, 20); expect(e.clear).toBe(false); });
});
