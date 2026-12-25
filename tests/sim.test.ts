import { describe, expect, it } from 'vitest';
import teamsJson from '../src/data/teams.json';
import { DT, freeze, Match, opp, T_IDEAL, thaw } from '../src/sim/match.ts';
import { emptyPad, type Pad } from '../src/sim/pad.ts';
import { RULES, type RuleId } from '../src/sim/rules.ts';
import type { Ev, TeamData, TeamId } from '../src/sim/types.ts';

const T = teamsJson as unknown as TeamData[];
const make = (rules: RuleId = 'NBA', humans: [boolean, boolean] = [false, false], minutes = 3, seed = 5) => new Match({ teams: [T[0], T[1]], rules, minutes, humans, skill: 'normal', seed });
const pad = (o: Partial<Pad> = {}): Pad => ({ ...emptyPad(), ...o });
const calls: string[] = [];
/** 選手1人だけが動ける、静かな場面を作る */
function scene(rules: RuleId = 'NBA', x = 9, z = 4) {
  calls.length = 0; const m = make(rules, [true, false]); m.phase = 'live'; m.hold = false; m.whistled = false; m.dir = [1, -1];
  m.p.forEach((p, i) => { p.x = p.tx = -12 + (i % 5); p.z = p.tz = i < 5 ? -6 : 6; p.y = p.vy = 0; p.st = 'run'; });
  for (const p of m.p) if (p.team === 1) { p.st = 'fall'; p.dur = 999; p.t = 0; }
  const p = m.p[0]; p.x = p.tx = x; p.z = p.tz = z; m.ball.x = x; m.ball.z = z; m.give(p, false); m.front = x > 0; m.shot = 24; m.ev = []; return m;
}
function run(m: Match, sec: number, f: (t: number) => Pad | null = () => pad(), until?: () => boolean): Ev[] {
  const out: Ev[] = []; calls.length = 0; for (let i = 0; i * DT < sec; i++) { m.step([f(i * DT), null]); for (const e of m.ev) { out.push(e); if (e.type === 'call') calls.push(e.title); } m.ev = []; if (until?.()) break; } return out;
}

describe('時間の反則', () => {
  it('24秒以内に打たないと相手ボール', () => { const m = scene(); m.shot = 0.5; m.ball.dribble = true; run(m, 1); expect(calls).toContain('24秒バイオレーション'); expect(m.restart).toMatchObject({ type: 'inbound', team: 1, shot: 24 }); });
  it('攻撃リバウンドの後は14秒、守備リバウンドの後は24秒', () => { const m = scene(); m.shot = 3; Object.assign(m.ball, { st: 'loose', owner: -1, reb: 0 }); m.ctl = false; m.give(m.p[1]); expect(m.shot).toBe(14); Object.assign(m.ball, { st: 'loose', owner: -1, reb: 0 }); m.ctl = false; m.give(m.p[6]); expect(m.shot).toBe(24); });
  it('8秒以内に運ばないと反則', () => { const m = scene('NBA', -8, 0); run(m, 9); expect(calls).toContain('8秒バイオレーション'); });
  it('攻撃側は制限区域に3秒を超えていられない', () => { const m = scene(); m.ball.dribble = true; const c = m.p[4]; for (let i = 0; i < 200 && !calls.length; i++) { m.t8 = 0; m.front = true; c.x = c.tx = m.R.hl - 3; c.z = c.tz = 0; run(m, DT * 0.9); } expect(calls).toContain('3秒バイオレーション'); });
  it('スローインは5秒以内', () => { const m = scene(); m.turnover(m.p[0], 'x', ''); const seen: string[] = []; m.o.humans = [false, true]; for (let i = 0; i < 60 * 12 && !seen.includes('5秒バイオレーション'); i++) { m.step([null, pad()]); for (const e of m.ev) if (e.type === 'call') seen.push(e.title); m.ev = []; } expect(seen).toContain('5秒バイオレーション'); });
  it('NBAだけ守備の3秒がある', () => { expect(RULES.NBA.def3).toBe(true); expect(RULES.FIBA.def3).toBe(false); });
});
describe('ボールの扱いの反則', () => {
  it('ドリブルをやめて歩くとトラベリング', () => { const m = scene(); m.ball.used = true; run(m, 2, () => pad({ mx: -1 })); expect(calls).toContain('トラベリング'); });
  it('打たずに着地してもトラベリング', () => { const m = scene(); run(m, 1.2, () => pad({ shoot: true })); expect(calls).toContain('トラベリング'); });
  it('ドリブルをやめた後にまたつくとダブルドリブル', () => { const m = scene(); m.ball.used = true; run(m, 0.2, (t) => pad({ move: t > 0.05 })); expect(calls).toContain('ダブルドリブル'); });
  it('運んだ後に自分側へ戻るとバックコート', () => { const m = scene('NBA', 1.2, 0); m.ball.dribble = true; m.front = true; run(m, 2, () => pad({ mx: -1 })); expect(calls).toContain('バックコート'); });
  it('線の外へ出ると相手ボール', () => { const m = scene('NBA', 5, 7); m.ball.dribble = true; run(m, 2, () => pad({ mz: 1 })); expect(calls).toContain('アウト・オブ・バウンズ'); expect(m.restart).toMatchObject({ team: 1 }); });
  it('落ちてくるシュートに触るとゴールテンディングで得点が認められる', () => {
    const m = scene(); const rx = m.rimX(0), b = m.ball, d = m.p[5]; d.x = rx - 0.3; d.z = 0; d.st = 'block'; d.t = 0; d.dur = 2; d.y = 3.3 - m.reach(d); d.vy = 0.1;
    m.passer = -1; Object.assign(b, { st: 'shot', owner: -1, x: rx - 0.35, y: 3.32, z: 0, vx: 0.2, vy: -1, vz: 0, t: 1, dur: 1.4, tried: 0, shot: { by: 0, team: 0, pts: 2, make: false, ft: false, kind: 'jumper', air: false, tx: rx, ty: 3.05, tz: 0, foul: -1, perfect: false, assist: -1, board: false, buzzer: false, dist: 5 } });
    run(m, 0.1); expect(calls).toContain('ゴールテンディング'); expect(m.score[0]).toBe(2);
  });
});
describe('反則とフリースロー', () => {
  it('チームの反則が5つ目からフリースロー', () => { const m = scene(); for (let i = 0; i < 4; i++) { m.foul(m.p[5 + i], m.p[0], 'x'); expect(m.restart?.type).toBe('inbound'); m.phase = 'live'; } m.foul(m.p[9], m.p[0], 'x'); expect(m.restart).toMatchObject({ type: 'ft', n: 2, team: 0 }); });
  it('NBAは終盤、2つ目からフリースロー。FIBAは変わらない', () => { for (const r of ['NBA', 'FIBA'] as const) { const m = scene(r); m.clock = 5; m.foul(m.p[5], m.p[0], 'x'); m.phase = 'live'; m.foul(m.p[6], m.p[0], 'x'); expect(m.restart?.type).toBe(r === 'NBA' ? 'ft' : 'inbound'); } });
  it('NBAは6つ、FIBAは5つで退場し、交代する', () => { for (const [r, n] of [['NBA', 6], ['FIBA', 5]] as const) { const m = scene(r), who = m.p[5].who; for (let i = 0; i < n; i++) { expect(m.out[1]).not.toContain(who); m.phase = 'live'; m.foul(m.p[5], m.p[0], 'x'); } expect(m.out[1]).toContain(who); run(m, 3, () => pad(), () => m.phase !== 'dead'); expect(m.p.some((p) => p.team === 1 && p.who === who)).toBe(false); } });
  it('フリースローは1点', () => { const m = scene(); m.dead('x', '', 1, { type: 'ft', team: 0, shooter: 0, n: 2, then: null }); let up = 0; run(m, 14, () => { const s = m.p[0]; if (m.phase !== 'ft') return pad(); if (s.st === 'ftshot') return pad({ shoot: s.t < T_IDEAL }); up++; return pad({ shoot: up % 10 === 0 }); }, () => m.phase === 'inbound'); const x = m.box[0][m.p[0].who]; expect(x.fta).toBe(2); expect(m.score[0]).toBe(x.ftm); });
});
describe('得点', () => {
  it('線の外は3点、中は2点（NBAとFIBAで距離が違う）', () => { const n = make('NBA'), f = make('FIBA'), at = (m: Match, d: number) => m.isThree(m.rimX(0) - d, 0, 0); expect(at(n, 7)).toBe(false); expect(at(n, 7.5)).toBe(true); expect(at(f, 7)).toBe(true); expect(at(f, 6.5)).toBe(false); });
  it('ブザーの前に離れたシュートは、時間切れの後でも得点になる', () => { const m = scene(); m.clock = 0.4; m.p[0].st = 'jumper'; m.p[0].dur = 0.72; m.release(m.p[0], 'jumper', 1, false); m.ball.shot!.make = true; const ev = run(m, 4, () => pad(), () => m.phase === 'break'); expect(m.score[0]).toBe(m.ball.shot?.pts ?? m.score[0]); expect(m.score[0]).toBeGreaterThan(1); expect(ev.some((e) => e.type === 'score' && e.buzzer)).toBe(true); expect(m.phase).toBe('break'); });
});
describe('試合の進み方', () => {
  it('同点なら延長、差があれば終わり', () => { for (const s of [10, 11]) { const m = scene(); m.q = 4; m.score = [10, s]; m.endPeriod(); expect(m.phase).toBe(s === 10 ? 'break' : 'over'); if (s === 10) { m.nextPeriod(); expect(m.q).toBe(5); expect(m.clock).toBeCloseTo(75); expect(m.phase).toBe('tip'); } } });
  it('後半は攻める向きが変わる', () => { const m = scene(); const d = m.dir[0]; m.q = 2; m.endPeriod(); m.nextPeriod(); expect(m.dir[0]).toBe(-d); });
  it('NBAは最初に取ったチームが第4、相手が第2・3クォーターのスローイン', () => { const got: TeamId[] = []; const m = scene(); m.first = 0; for (let q = 1; q < 4; q++) { m.q = q; m.endPeriod(); m.nextPeriod(); got.push(m.poss); } expect(got).toEqual([1, 1, 0]); });
  it('FIBAはジャンプボールの代わりに交互', () => { const m = scene('FIBA'); m.arrow = 1; m.dead('x', '', -1, { type: 'jump', x: 0 }, 0.1); run(m, 0.3); expect(m.poss).toBe(1); expect(m.phase).toBe('inbound'); expect(m.arrow).toBe(0); });
  it('同じ種なら同じ結果。途中で保存して戻しても続きが同じ', () => { const a = make(), b = make(); const go = (m: Match, n: number) => { for (let i = 0; i < n; i++) { m.step([null, null]); m.ev = []; if (m.phase === 'break') m.nextPeriod(); } }; go(a, 6000); go(b, 3000); const c = thaw(freeze(b)); go(c, 3000); expect(JSON.parse(freeze(c))).toEqual(JSON.parse(freeze(a))); });
  it.each(['NBA', 'FIBA'] as const)('最後まで進み、記録と得点が合う（%s）', (r) => { for (let g = 0; g < 4; g++) { const m = new Match({ teams: [T[g * 9], T[g * 9 + 40]], rules: r, minutes: 2, humans: [false, false], skill: 'normal', seed: g }); for (let i = 0; i < 60 * 60 * 40 && m.phase !== 'over'; i++) { m.step([null, null]); m.ev = []; if (m.phase === 'break') m.nextPeriod(); } expect(m.phase).toBe('over'); for (const t of [0, 1] as TeamId[]) { expect(m.box[t].reduce((s, b) => s + b.pts, 0)).toBe(m.score[t]); expect(m.byQ.reduce((s, q) => s + q[t], 0)).toBe(m.score[t]); for (const b of m.box[t]) { expect(b.pts).toBe(b.ftm + 2 * b.fgm + b.tpm); expect(b.fgm).toBeLessThanOrEqual(b.fga); expect(b.tpm).toBeLessThanOrEqual(b.tpa); } } expect(m.score[0]).not.toBe(m.score[opp(0)]); } });
});
