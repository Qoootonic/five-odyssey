import { DT, Match, SHOOT } from '../sim/match.ts';
import { RIM_Y } from '../sim/rules.ts';
import type { Ev, SkillId, TeamData } from '../sim/types.ts';
import { hyp } from '../sim/util.ts';

/** 練習。少人数で並べ、成功か失敗が決まったら並べ直す */
export type DrillId = 'dribble' | 'cross' | 'pass' | 'mid' | 'three' | 'drive' | 'ft' | 'steal' | 'contest' | 'rebound' | 'stop' | 'free';
export interface Mark { x: number; z: number; r: number; /** いま狙う所か */ on: boolean }
/** 操作の名前。画面側で、使っている機器のボタン名に変える */
export type Act = 'shoot' | 'pass' | 'move' | 'dash' | 'guard' | 'steal' | 'jump' | 'stick';
type Say = (a: Act) => string;
export interface DrillDef { id: DrillId; group: string; name: string; n: [number, number]; goal: number; /** 1回の制限時間 */ sec?: number; tip: (k: Say) => string; set: (d: Drill) => void; check?: (d: Drill, ev: Ev[]) => 'ok' | 'ng' | null }
const lost = (d: Drill) => d.m.phase === 'dead' || (d.m.ctl && d.m.poss === 1);
const scored = (ev: Ev[]) => ev.find((e) => e.type === 'score') as Extract<Ev, { type: 'score' }> | undefined;
/** シュートが外れて、リングや床に落ちた */
const missed = (d: Drill) => d.shot && d.m.ball.st !== 'shot' && d.m.ball.st !== 'net';
const COURSE: [number, number][] = [[3, -4], [6, -1.5], [3.5, 1.5], [7, 4.5], [10, 3], [8, -0.5], [10.5, -4]];
/** ゴールから見た角度（度）と距離で、立つ所を決める。角度は正面が0 */
const at = (d: Drill, deg: number, l: number): [number, number] => { const a = (deg * Math.PI) / 180, z = Math.sin(a) * l; return [d.m.rimX(0) - Math.cos(a) * l, z]; };
const shooting = (three: boolean) => ({
  set: (d: Drill) => { const g = [0, 40, -40, 74, -74][d.tries % 5], [x, z] = at(d, g, three ? d.m.R.arc + 0.35 : 4.6); d.me(x, z); d.marks = [{ x, z, r: 0.75, on: true }]; },
  check: (d: Drill, ev: Ev[]) => (scored(ev) ? 'ok' as const : lost(d) || missed(d) ? 'ng' as const : null),
});
/** 相手がボールを持ち、自分が間に立つ */
const face = (d: Drill, x: number, z: number, gap: number) => { const m = d.m, b = m.p[1], rx = m.rimX(1), l = Math.max(0.5, hyp(rx - x, z)); m.place(b, x, z); m.place(m.p[0], x + ((rx - x) / l) * gap, z - (z / l) * gap); m.give(b, true); m.ctrl = [0, 1]; };
export const DRILLS: DrillDef[] = [
  { id: 'dribble', group: '攻め', name: 'ドリブル', n: [1, 0], goal: 3, sec: 25, tip: (k) => `${k('stick')}で動いて、黄色の輪を順番に通ります。${k('dash')}でダッシュします。`,
    set: (d) => { d.me(0.5, 0); d.at = 0; d.marks = COURSE.map(([x, z], i) => ({ x, z, r: 0.8, on: !i })); },
    check: (d) => { if (lost(d)) return 'ng'; const p = d.m.p[0], c = d.marks[0]; if (c && hyp(p.x - c.x, p.z - c.z) < c.r) { d.marks.shift(); if (d.marks[0]) d.marks[0].on = true; d.tick = true; } return d.marks.length ? null : 'ok'; } },
  { id: 'cross', group: '攻め', name: 'ドリブル技で抜く', n: [1, 1], goal: 5, sec: 12, tip: (k) => `相手に近づいたら、${k('move')}で横へかわします。抜いてゴール前の輪に入れば成功です。`,
    set: (d) => { d.me(4.4, 0); d.m.place(d.m.p[1], 7.2, 0); d.marks = [{ x: d.m.rimX(0) - 1.1, z: 0, r: 1.5, on: true }]; }, check: (d, ev) => { const p = d.m.p[0], c = d.marks[0]; return lost(d) || missed(d) ? 'ng' : scored(ev) || (d.m.ball.owner === 0 && hyp(p.x - c.x, p.z - c.z) < c.r) ? 'ok' : null; } },
  { id: 'pass', group: '攻め', name: 'パス', n: [5, 0], goal: 8, sec: 8, tip: (k) => `${k('stick')}で黄色の輪の味方の方を向き、${k('pass')}でパスします。受けた選手から、次の味方へつなぎます。`,
    set: (d) => { if (d.last !== 'ok') { const m = d.m; d.me(4.5, 0); [[8, 5], [8, -5], [12.6, -5.6], [11.5, 3]].forEach(([x, z], i) => m.place(m.p[i + 1], x, z)); m.clock = 60; } d.next(); },
    check: (d) => { const m = d.m, q = m.p[d.at], c = d.marks[0]; if (c) { c.x = q.x; c.z = q.z; } if (lost(d) || d.shot) return 'ng'; return m.ball.st === 'held' && m.ball.owner !== d.from ? (m.ball.owner === d.at ? 'ok' : 'ng') : null; } },
  { id: 'mid', group: 'シュート', name: '中距離シュート', n: [1, 0], goal: 5, tip: (k) => `${k('shoot')}で跳び、目盛りの黄色い線で指を離します。`, ...shooting(false) },
  { id: 'three', group: 'シュート', name: '3ポイント', n: [1, 0], goal: 5, tip: (k) => `線の外から打ちます。${k('shoot')}で跳び、目盛りの黄色い線で指を離します。`, ...shooting(true) },
  { id: 'drive', group: 'シュート', name: 'レイアップとダンク', n: [1, 0], goal: 5, sec: 8, tip: (k) => `${k('dash')}でゴールへ向かい、近くに来たら${k('shoot')}で打ちます。跳べる選手はダンクになります。`,
    set: (d) => { const [x, z] = at(d, [0, 45, -45][d.tries % 3], 7); d.me(x, z); }, check: (d, ev) => { const s = scored(ev); return s ? (s.kind === 'jumper' ? 'ng' : 'ok') : lost(d) || missed(d) ? 'ng' : null; } },
  { id: 'ft', group: 'シュート', name: 'フリースロー', n: [1, 0], goal: 5, tip: (k) => `${k('shoot')}で構え、目盛りの黄色い線で指を離します。`,
    set: (d) => { const m = d.m; m.phase = 'ft'; m.restart = { type: 'ft', team: 0, shooter: 0, n: 1, then: null }; m.ftn = 0; m.ftOf = 99; m.ftWait = 0; m.ftSetup(); }, check: (d, ev) => (scored(ev) ? 'ok' : missed(d) ? 'ng' : null) },
  { id: 'steal', group: '守り', name: 'ボールを奪う', n: [1, 1], goal: 3, sec: 15, tip: (k) => `相手に近づいて${k('steal')}で手を出します。離れすぎると届きません。ここでは反則になりません。`,
    set: (d) => face(d, -6 - (d.tries % 2), d.tries % 2 ? 2.5 : -2, 1.2), check: (d) => (d.m.ctl && d.m.poss === 0 ? 'ok' : null) },
  { id: 'contest', group: '守り', name: 'シュートをじゃまする', n: [1, 1], goal: 5, tip: (k) => `相手が跳んだら、すぐ近くから${k('jump')}で跳びます。相手がボールを離すときに、手を上げて跳んでいれば成功です。`,
    set: (d) => { const g = [0, 35, -35][d.tries % 3], a = (g * Math.PI) / 180, l = 5.2; face(d, d.m.rimX(1) + Math.cos(a) * l, Math.sin(a) * l, 1.1); d.at = 0; d.fire = 1.2 + d.m.rng.next() * 1.6; },
    check: (d) => { const p = d.m.p[0], q = d.m.p[1]; if (d.m.ctl && d.m.poss === 0) return 'ok'; if (!d.shot) return null; return d.m.ball.st !== 'shot' || (p.st === 'block' && p.y > 0.05 && hyp(p.x - q.x, p.z - q.z) < 1.9) ? 'ok' : 'ng'; } },
  { id: 'rebound', group: '守り', name: 'リバウンド', n: [1, 1], goal: 5, sec: 8, tip: (k) => `白い輪がボールの落ちる所です。相手より先に入り、落ちてくるときに${k('jump')}で跳びます。`,
    set: (d) => { const m = d.m, s = d.tries % 2 ? 1 : -1, r = m.rng, rx = m.rimX(1); m.ctl = false; m.poss = 1; m.place(m.p[0], rx + 3.4, s * 1.6); m.place(m.p[1], rx + 4.4, -s * 1.6); m.ctrl = [0, 1]; m.loose(r.range(1.3, 2.6), r.range(3.6, 4.6), r.range(-1.8, 1.8), 1); Object.assign(m.ball, { x: rx, ox: rx, y: RIM_Y + 0.15, oy: RIM_Y + 0.15, z: 0, oz: 0, reb: 1 }); },
    check: (d) => (d.m.ctl ? (d.m.poss === 0 ? 'ok' : 'ng') : d.m.phase === 'dead' ? 'ng' : null) },
  { id: 'stop', group: '守り', name: '1対1で止める', n: [1, 1], goal: 3, sec: 14, tip: (k) => `相手とゴールの間に立ち続けます。${k('guard')}で体を寄せ、${k('steal')}で奪い、${k('jump')}でブロック。点を取られなければ成功です。`,
    set: (d) => face(d, d.m.rimX(1) + 8.5, d.tries % 2 ? 2 : -2, 2), check: (d, ev) => (scored(ev) ? 'ng' : missed(d) || (d.m.ctl && d.m.poss === 0) || d.m.phase === 'dead' || d.left <= DT ? 'ok' : null) },
  { id: 'free', group: '自由', name: '自由に練習', n: [1, 0], goal: 0, tip: () => '時間も相手もなしで、好きなだけボールをさわれます。', set: (d) => { d.m.practiceReset(); } },
];
export class Drill {
  m: Match; def: DrillDef; count = 0; tries = 0; marks: Mark[] = []; left = 0; last: 'ok' | 'ng' | null = null; clear = false;
  /** 輪を通った（音を鳴らす） */ tick = false;
  /** いま成功・失敗が決まった */ now: 'ok' | 'ng' | null = null;
  at = 0; from = 0; fire = 0; shot = false; best = 0; made = 0; private wait = -1;
  constructor(def: DrillDef, teams: [TeamData, TeamData], who: number, skill: SkillId, seed: number, kits?: [0 | 1, 0 | 1]) {
    this.def = def; this.m = new Match({ teams, rules: teams[0].league === 'NBA' ? 'NBA' : 'FIBA', minutes: 5, humans: [true, false], skill, seed, kits, practice: { n: def.n, def: false } });
    const p = this.m.p[0]; for (const q of this.m.p) if (q.team === 0 && q.who === who) { q.who = 0; q.info = teams[0].players[0]; } p.who = who; p.info = teams[0].players[who]; this.arrange();
  }
  me(x: number, z: number) { const m = this.m; m.place(m.p[0], x, z); m.give(m.p[0], true); m.p[0].face = Math.atan2(-z, m.rimX(0) - x); m.ctrl[0] = 0; }
  /** 次にパスを出す相手 */
  next() { const m = this.m, l = m.team(0).filter((p) => p.id !== m.ball.owner), q = l[Math.floor(m.rng.next() * l.length)]; this.from = m.ball.owner; this.at = q.id; this.marks = [{ x: q.x, z: q.z, r: 0.8, on: true }]; }
  private arrange() {
    const m = this.m; this.wait = -1; this.shot = false; this.marks = []; this.left = this.def.sec ?? 0; this.fire = 0;
    if (!(this.def.id === 'pass' && this.last === 'ok')) { m.phase = 'live'; m.pt = 0; m.whistled = m.hold = m.timeUp = false; m.restart = null; m.wind = null; m.carry = m.fetch = -1; m.shot = 24; m.t5 = m.line = m.back = 0; m.front = true; m.ctl = false; Object.assign(m.ball, { st: 'loose', owner: -1, shot: null, reb: -1, tried: 0 }); for (const p of m.p) { p.stamina = 1; p.cool = 0; p.aim = 0; p.think = 0.3; p.drive = 0; m.place(p, -12, 6); } }
    m.front = true; this.def.set(this); m.front = true; const b = m.ball; if (b.st === 'held') m.handAt(m.p[b.owner]); b.ox = b.x; b.oy = b.y; b.oz = b.z;
  }
  /** Match.step の後に呼ぶ。ev はそのコマの出来事 */
  step(ev: Ev[]) {
    const m = this.m, b = m.ball; this.now = null; this.tick = false; for (const p of m.p) p.stamina = Math.max(p.stamina, 0.7);
    if (!this.def.check || this.clear) { if (m.clock > 1) m.clock -= DT; else m.clock = 200; return; }
    if (b.st === 'shot') this.shot = true;
    if (this.wait >= 0) { if ((this.wait -= DT) < 0) { if (this.count >= this.def.goal) this.clear = true; else this.arrange(); } return; }
    m.clock = this.def.group === '守り' ? Math.max(2, this.left || 20) : m.clock > 1 ? m.clock - DT : 200; m.shot = 24;
    // 守りの練習の相手の動き
    if (this.def.id === 'steal') { const q = m.p[1]; q.think = 1; q.drive = 0; q.tx = m.rimX(1) + 7 + Math.sin(this.left * 0.9) * 1.6; q.tz = Math.sin(this.left * 1.3) * 3; q.dash = false; }
    if (this.def.id === 'contest' && b.owner === 1) { const q = m.p[1]; if (!SHOOT.includes(q.st)) { q.think = 1; q.drive = 0; q.tx = q.x; q.tz = q.z; if ((this.fire -= DT) <= 0) { q.vx = q.vz = 0; m.shoot(q); } } }
    if (this.def.sec) this.left = Math.max(0, this.left - DT);
    let r = this.def.check(this, ev); if (!r && this.def.sec && this.left <= 0) r = 'ng'; if (!r) return;
    this.tries++; this.last = this.now = r; if (r === 'ok') { this.count++; if (this.def.id === 'dribble') { const t = this.def.sec! - this.left; if (!this.best || t < this.best) this.best = t; } }
    this.wait = this.def.id === 'pass' && r === 'ok' ? (this.count >= this.def.goal ? 0.8 : 0) : this.def.id === 'ft' ? 1 : 1.3;
  }
}
