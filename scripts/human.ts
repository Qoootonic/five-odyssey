// 人の操作をまねたボットで、強さごとの勝ちやすさを見る： node scripts/human.ts [試合数] [タイミングのばらつき秒]
import teams from '../src/data/teams.json' with { type: 'json' };
import { Match, T_IDEAL } from '../src/sim/match.ts';
import { emptyPad } from '../src/sim/pad.ts';
import type { TeamData } from '../src/sim/types.ts';
const n = +(process.argv[2] ?? 10), dev = +(process.argv[3] ?? 0.06), l = (teams as unknown as TeamData[]).filter((t) => t.league === 'NBA');
for (const skill of ['easy', 'normal', 'hard'] as const) {
  let win = 0, a = 0, b = 0, fgm = 0, fga = 0, to = 0, ofg = 0, ofa = 0; const calls: Record<string, number> = {};
  for (let g = 0; g < n; g++) {
    const m = new Match({ teams: [l[(g * 7) % 30], l[(g * 7 + 3) % 30]], rules: 'NBA', minutes: 3, humans: [true, false], skill, seed: 50 + g }); let s = 7 + g, rel = 0, want = 0, plan = 0, react = 0;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, gs = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;
    for (let i = 0; i < 60 * 60 * 50 && m.phase !== 'over'; i++) {
      const d = emptyPad(), p = m.p[m.ctrl[0]], o = m.owner(); 
      if (m.phase === 'tip') d.shoot = m.pt > 2.2 + g * 0.01 && m.pt < 2.5;
      else if (o === p) {
        if (p.st === 'jumper' || p.st === 'ftshot') d.shoot = p.t < rel;
        else if (m.phase === 'ft') { d.shoot = i % 40 < 3 && m.pt > 1; rel = T_IDEAL + gs() * dev; }
        else if (m.phase === 'inbound') d.pass = i % 30 === 0 && m.t5 > 0.6;
        else { const rx = m.rimX(0) - p.x, r = Math.hypot(rx, p.z); if (want-- <= 0) { plan = rnd(); want = 90; } d.mx = rx / r; d.mz = -p.z / r; d.dash = true;
          const e = m.nearest(p.x, p.z, 1)!, open = Math.hypot(e.x - p.x, e.z - p.z);
          if ((r < 3.2 || (r < 7.6 && open > 1.7) || (m.shot < 5 && r < 9)) && i % 3 === 0) { d.shoot = true; rel = T_IDEAL + gs() * dev; if (r > 4) d.mx = d.mz = 0; } else if (plan < 0.45 && i % 50 === 0 && r < 11) d.pass = true; else if (plan > 0.8 && i % 50 === 0) d.move = true; }
      } else if (m.poss === 1 && m.ctl && o) { const r = Math.hypot(o.x - p.x, o.z - p.z); if (r > 3 && i % 45 === 0) d.pass = true; d.lob = r < 4; d.mx = (o.x - p.x) / r; d.mz = (o.z - p.z) / r; d.dash = r > 2; if (o.st === 'jumper') { if (++react === 13) d.shoot = true; } else react = 0; if (r < 1.1 && i % 170 === 0) d.move = true; }
      else { const r = Math.hypot(m.ball.x - p.x, m.ball.z - p.z) || 1; d.mx = (m.ball.x - p.x) / r; d.mz = (m.ball.z - p.z) / r; d.dash = true; if (m.ball.reb >= 0 && r < 1.2 && i % 20 === 0) d.shoot = true; }
      m.step([d, null]); for (const e of m.ev) if (e.type === 'call' && e.team === 0) calls[e.title] = (calls[e.title] ?? 0) + 1; m.ev = []; if (m.phase === 'break') m.nextPeriod();
    }
    if (m.score[0] > m.score[1]) win++; a += m.score[0]; b += m.score[1]; for (const x of m.box[0]) { fgm += x.fgm; fga += x.fga; to += x.to; } for (const x of m.box[1]) { ofg += x.fgm; ofa += x.fga; }
  }
  console.log(skill, `勝ち ${win}/${n}  平均 ${(a / n).toFixed(1)}-${(b / n).toFixed(1)}  FG ${((fgm / fga) * 100).toFixed(0)}%（${(fga / n).toFixed(0)}本） 相手 ${((ofg / ofa) * 100).toFixed(0)}%  ミス ${(to / n).toFixed(1)}`, JSON.stringify(Object.fromEntries(Object.entries(calls).map(([k, v]) => [k, +(v / n).toFixed(1)]))));
}
