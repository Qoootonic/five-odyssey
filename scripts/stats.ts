// CPU同士の試合をたくさん回して、統計が本物らしいかを見る： node scripts/stats.ts [試合数] [NBA|FIBA] [分]
import teams from '../src/data/teams.json' with { type: 'json' };
import { Match } from '../src/sim/match.ts';
import type { Box, TeamData } from '../src/sim/types.ts';
const n = +(process.argv[2] ?? 12), rules = (process.argv[3] ?? 'NBA') as 'NBA' | 'FIBA', minutes = +(process.argv[4] ?? 3), l = (teams as unknown as TeamData[]).filter((t) => (rules === 'NBA' ? t.league === 'NBA' : t.league === 'PREMIER'));
const sum: Record<string, number> = {}, calls: Record<string, number> = {}; const kinds: Record<string, number[]> = {}; let ot = 0, pts = 0, stuck = 0, real = 0; const t0 = performance.now(), scores: string[] = [];
for (let g = 0; g < n; g++) {
  const m = new Match({ teams: [l[(g * 7) % l.length], l[(g * 7 + 3) % l.length]], rules, minutes, humans: [false, false], skill: 'normal', seed: 100 + g }); let i = 0; const rel = m.release.bind(m); m.release = (p, kind, f, ok, ft) => { if (!ft) { const d = m.rimD(p, p.team), k = kind === 'jumper' ? (m.isThree(p.ax, p.az, p.team) ? '3P' : '2P') : kind, a = (kinds[k] ??= [0, 0, 0, 0]), c = m.contest(p, kind !== 'jumper'); a[0]++; a[1] += c; a[2] += d; a[3] += m.chance(p, kind, c); } rel(p, kind, f, ok, ft); };
  for (; i < 60 * 60 * 60 && m.phase !== 'over'; i++) { m.step([null, null]); for (const e of m.ev) if (e.type === 'call') calls[e.title] = (calls[e.title] ?? 0) + 1; m.ev = []; if (m.phase === 'break') m.nextPeriod(); if (m.p.some((p) => Number.isNaN(p.x)) || Number.isNaN(m.ball.x)) throw new Error('NaN'); }
  if (m.phase !== 'over') { stuck++; console.log('終わらない', g, m.phase, m.ball.st, m.q, m.clock, m.restart); }
  real += i / 60; if (m.q > 4) ot++; scores.push(m.score.join('-')); pts += m.score[0] + m.score[1];
  for (const t of m.box) for (const b of t) for (const k in b) sum[k] = (sum[k] ?? 0) + b[k as keyof Box];
}
const k = 48 / (minutes * 4) / n / 2, f = (x: number) => x.toFixed(1);
console.log(`${n}試合 延長${ot} 止まった${stuck} 1試合の実時間${f(real / n / 60)}分 計算${f((performance.now() - t0) / n)}ms`); console.log(scores.join(' '));
console.log('48分あたり1チーム：', Object.entries(sum).filter(([a]) => !['min', 'pm'].includes(a)).map(([a, v]) => `${a} ${f(v * k)}`).join('  '));
console.log(`FG% ${f((sum.fgm / sum.fga) * 100)}  3P% ${f((sum.tpm / sum.tpa) * 100)}  FT% ${f((sum.ftm / Math.max(1, sum.fta)) * 100)}`);
console.log('1試合あたり：', Object.entries(calls).sort((a, b) => b[1] - a[1]).map(([a, v]) => `${a} ${f(v / n)}`).join('  '));
for (const [a, v] of Object.entries(kinds)) console.log(a, '本数', f(v[0] * k), '守備', (v[1] / v[0]).toFixed(2), '距離', f(v[2] / v[0]), '確率', (v[3] / v[0]).toFixed(2));
