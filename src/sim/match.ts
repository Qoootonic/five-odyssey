import { emptyPad } from './pad.ts';
import { atan2, cos, sin } from './dmath.ts';
import { BALL_R, RIM_R, RIM_Y, RULES, type Rules } from './rules.ts';
import { STATS, type Ball, type Box, type Ev, type Opts, type Pad, type Phase, type Player, type PlayerData, type Restart, type Shot, type Stat, type TeamId } from './types.ts';
import { angDiff, clamp, hyp, Rng } from './util.ts';
import { think } from './ai.ts';

export const DT = 1 / 60, G = 9.8;
/** シュートを離すのに一番よい瞬間と、着地の瞬間（ボタンを押してからの秒数） */
export const T_IDEAL = 0.44, T_LAND = 0.72;
export const opp = (t: TeamId): TeamId => (t ? 0 : 1);
const IX = Object.fromEntries(STATS.map((s, i) => [s, i])) as Record<Stat, number>;
export const stat = (i: PlayerData, s: Stat) => i.r[IX[s]];
export const overall = (i: PlayerData) => {
  const v = (s: Stat) => stat(i, s), big = i.pos === 'C' || i.pos === 'PF';
  return Math.round(big ? v('ins') * 0.28 + v('reb') * 0.2 + v('def') * 0.2 + v('blk') * 0.12 + v('jmp') * 0.1 + v('mid') * 0.1 : v('tri') * 0.22 + v('mid') * 0.14 + v('ins') * 0.16 + v('hnd') * 0.14 + v('pas') * 0.12 + v('def') * 0.14 + v('spd') * 0.08);
};
export const teamPower = (ps: PlayerData[]) => Math.round(ps.slice(0, 5).reduce((s, p) => s + overall(p), 0) * 0.16 + ps.slice(5, 9).reduce((s, p) => s + overall(p), 0) * 0.05);
/** 能力値の平均の基準（NBAのチームの水準） */
const LEVEL = 76;
/** 人の操作に対する手加減。steal=人のスティールとパスカット、fin=人のシュート、ai=コンピュータのシュート */
const EASE = { easy: { steal: 1, fin: 1, ai: 0.88 }, normal: { steal: 0.6, fin: 0.9, ai: 1.06 }, hard: { steal: 0.42, fin: 0.86, ai: 1.12 } };
const emptyBox = (): Box => ({ min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, or: 0, dr: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, pm: 0 });
/** 腕を伸ばしたとき、足の裏から手のひらまでの高さ。画面の選手の腕の長さに合わせてあり、ダンクのボールはここに置く */
const palm = (p: Player) => p.info.cm * 0.0108;
/** スローインで振りかぶる時間 */
const WIND = 0.24;
export const SHOOT = ['jumper', 'layup', 'dunk', 'ftshot'];
const BUSY = [...SHOOT, 'block', 'pass', 'steal', 'fake', 'stagger', 'fall', 'hang'];

export class Match {
  o: Opts; R: Rules; rng: Rng;
  p: Player[] = [];
  /** こぼれたシュートごとの、位置取りの運（選手10人分）。背の高い選手だけに集まらないようにする */
  luck: number[] = Array(10).fill(0);
  ball: Ball = { st: 'dead', owner: -1, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, ox: 0, oy: 1, oz: 0, dribble: false, used: false, phase: 0, from: -1, to: -1, t: 0, dur: 1, lob: false, tried: 0, last: 0, shot: null, reb: -1 };
  dir: [number, number] = [1, -1];
  phase: Phase = 'tip'; pt = 0;
  q = 1; clock: number; shot = 24; score: [number, number] = [0, 0]; byQ: [number, number][] = [[0, 0]];
  fouls: [number, number] = [0, 0]; lateFouls: [number, number] = [0, 0];
  box: [Box[], Box[]]; out: [number[], number[]] = [[], []];
  ctrl: [number, number] = [0, 5];
  poss: TeamId = 0; /** poss のチームがボールを支配しているか */ ctl = false;
  front = false; t8 = 0; t5 = 0; back = 0; line = 0;
  restart: Restart | null = null; thrower = -1; /** 触れるまで時計を動かさない */ hold = false;
  whistled = false; timeUp = false; first: TeamId = 0; arrow: TeamId = 0;
  ftn = 0; ftOf = 0; idle: [number, number] = [0, 0]; press: [number, number] = [0, 0];
  /** 最後にパスを出した選手（アシスト用）と、その後の時間 */ passer = -1; passT = 9;
  prev: [Pad, Pad] = [emptyPad(), emptyPad()];
  screen: [number, number] = [-1, -1]; help: [number, number] = [0, 0]; lastTiming = -9; timingT = 9; /** そのシュートを打った側 */ timingBy: TeamId = 0;
  ev: Ev[] = [];
  /** 直前の大きな場面（リプレイ用） */
  constructor(o: Opts) {
    this.o = o; this.R = RULES[o.rules]; this.rng = new Rng(o.seed); this.clock = o.minutes * 60;
    const lv = o.teams.flatMap((t) => t.players.slice(0, 9)); this.shift = Math.round((LEVEL - lv.reduce((s, p) => s + p.r.reduce((a, b) => a + b, 0) / p.r.length, 0) / lv.length));
    this.box = [o.teams[0].players.map(emptyBox), o.teams[1].players.map(emptyBox)];
    for (const t of [0, 1] as TeamId[]) for (let i = 0; i < (o.practice ? o.practice.n[t] : 5); i++) {
      this.p.push({ id: this.p.length, team: t, who: i, info: o.teams[t].players[i], x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, ox: 0, oz: 0, oy: 0, face: 0, st: 'run', t: 0, dur: 0, ax: 0, az: 0, bx: 0, bz: 0, stamina: 1, cool: 0, lane: 0, side: 1, run: false, tx: 0, tz: 0, dash: false, cut: 0, think: 0, react: 0, drive: 0, aim: 0, rolled: 0 });
    }
    if (o.practice) { this.ctrl = [0, 1]; this.practiceReset(); } else this.jumpBall(0);
  }
  // ───────── 便利なもの
  team(t: TeamId) { return this.p.filter((p) => p.team === t); }
  /** 能力値。リーグごとの水準の差は、対戦する2チームの平均で補正する（両チームの差はそのまま残る） */
  rt(p: Player, s: Stat) { return Math.min(99, stat(p.info, s) + this.shift); }
  shift = 0;
  bx(p: Player) { return this.box[p.team][p.who]; }
  /** そのチームが攻めるリングの位置 */
  rimX(t: TeamId) { return this.dir[t] * (this.R.hl - this.R.rim); }
  rimD(p: { x: number; z: number }, t: TeamId) { return hyp(p.x - this.rimX(t), p.z); }
  isThree(x: number, z: number, t: TeamId) {
    const R = this.R; if (x * this.dir[t] < 0) return true;
    const fromLine = R.hl - x * this.dir[t], straight = R.rim + Math.sqrt(Math.max(0, R.arc * R.arc - R.corner * R.corner));
    return fromLine < straight ? Math.abs(z) > R.corner : this.rimD({ x, z }, t) > R.arc;
  }
  inLane(x: number, z: number, t: TeamId) { const u = this.R.hl - x * this.dir[t]; return u < this.R.ft && u > 0 && Math.abs(z) < this.R.lane; }
  owner(): Player | null { return this.ball.owner >= 0 ? this.p[this.ball.owner] : null; }
  reach(p: Player) { return p.info.cm * 0.0133; }
  human(t: TeamId) { return this.o.humans[t]; }
  isUser(p: Player) { return this.human(p.team) && this.ctrl[p.team] === p.id; }
  man(p: Player): Player | null { return this.o.practice ? this.team(opp(p.team))[0] ?? null : this.p[(p.id + 5) % 10]; }
  nearest(x: number, z: number, t: TeamId, not = -1): Player | null { let b: Player | null = null, d = 1e9; for (const p of this.p) if (p.team === t && p.id !== not) { const e = hyp(p.x - x, p.z - z); if (e < d) { d = e; b = p; } } return b; }
  otLen() { return this.o.minutes * 60 * (5 / this.R.official); }
  /** 終盤（公式の残り2分にあたる時間）か */
  late(min = 2) { return this.clock <= Math.min(min * 60, (this.o.minutes * 60 * min) / this.R.official); }
  penalty(t: TeamId) { // t が反則したとき、相手にフリースローが与えられるか（今の反則を数えた後）
    const R = this.R, n = this.q > 4 ? R.bonusOt : R.bonus;
    return this.fouls[t] >= n || (R.late2 && this.lateFouls[t] >= 2);
  }
  shotOff() { return this.clock < this.shot - 0.01 || !!this.o.practice; }
  say(title: string, note: string, team: TeamId | -1) { this.ev.push({ type: 'call', title, note, team }); }
  set(p: Player, st: Player['st'], dur = 0) { p.st = st; p.t = 0; p.dur = dur; }

  // ───────── 進行
  jumpBall(x: number) {
    this.phase = 'tip'; this.pt = 0; this.carry = this.fetch = -1; this.restart = null; this.ctl = false; this.hold = true;
    Object.assign(this.ball, { st: 'dead', owner: -1, x, y: 1.2, z: 0, vx: 0, vy: 0, vz: 0, shot: null, reb: -1 });
    for (const p of this.p) {
      const i = p.id % 5, s = p.team ? 1 : -1;
      this.place(p, i === 4 ? x - this.dir[p.team] * 0.5 : x + [-1, 0.2, 1, -0.6][i] * 2.6, i === 4 ? 0 : [s * 2.4, s * 3, s * 2.4, s * 3.4][i]);
      p.face = atan2(-p.z, x - p.x);
    }
    this.ctrl = [4, 9];
  }
  place(p: Player, x: number, z: number) { p.x = p.ox = p.tx = x; p.z = p.oz = p.tz = z; p.y = p.oy = p.vx = p.vy = p.vz = 0; this.set(p, 'run'); p.lane = 0; }
  practiceReset() {
    this.carry = this.fetch = -1; this.phase = 'live'; this.pt = 0; this.whistled = false; this.shot = 24; this.t8 = 0; this.hold = false; this.restart = null; this.timeUp = false;
    this.p.forEach((p) => this.place(p, p.team ? 8.2 : 5.5 + (p.id ? 3 : 0), p.team ? 0 : p.id ? (p.id % 2 ? 4.5 : -4.5) : 0));
    if (this.o.practice!.def) { this.ctrl = [0, 1]; const a = this.p[0], b = this.p[1]; this.place(a, -8.5, 0); this.place(b, -5, 0); this.give(b, true); } else this.give(this.p[0], true);
    this.front = true;
  }
  /** 止まっているボールを持っている選手と、拾いに行く選手（どちらも -1 はいない） */ carry = -1; fetch = -1;
  /** パスで振りかぶっているときの、投げる相手 */ wind: { to: number; lob: boolean; /** 投げるまでの時間 */ t: number } | null = null;
  /** 笛を吹いて止める */
  dead(title: string, note: string, team: TeamId | -1, r: Restart, wait = 1.9) {
    if (this.phase === 'dead' || this.phase === 'over') return;
    this.phase = 'dead'; this.pt = -wait; this.restart = r; this.ctl = false; this.whistled = true;
    const h = this.ball.st === 'held' && !this.o.practice ? this.p[this.ball.owner] : null; this.wind = null; this.carry = this.fetch = -1;
    this.ball.shot = null; if (h && h.st !== 'fall' && h.y <= 0) { this.take(h); } else if (this.ball.st !== 'loose' && this.ball.st !== 'net') { this.ball.st = 'loose'; this.ball.owner = -1; this.ball.vx *= 0.3; this.ball.vz *= 0.3; }
    this.ev.push({ type: 'whistle' }); this.say(title, note, team);
  }
  /** 反則で相手ボール。線の外の、いちばん近い所から */
  turnover(by: Player | null, title: string, note: string, half = false) {
    const t = by ? by.team : this.poss, o = opp(t), b = this.ball;
    if (by) this.bx(by).to++;
    if (this.o.practice) { this.dead(title, note, t, { type: 'inbound', team: 0, x: 0, z: 0, shot: 24 }, 1.6); return; }
    this.dead(title, note, t, { type: 'inbound', team: o, ...(half ? { x: 0, z: this.R.hw } : this.sideSpot(b.x, b.z)), shot: 24 });
  }
  sideSpot(x: number, z: number) { const m = this.R.hl - this.R.ft; return { x: clamp(x, -m, m), z: (z < 0 ? -1 : 1) * this.R.hw }; }
  private begin(r: Restart) {
    this.restart = r; this.pt = 0; this.whistled = false; this.t5 = 0; this.back = 0; this.line = 0;
    if (this.timeUp && r.type !== 'ft') { this.endPeriod(); return; }
    this.subs();
    if (this.o.practice) { this.practiceReset(); return; }
    if (r.type === 'jump') {
      if (this.R.arrow) { const t = this.arrow; this.arrow = opp(t); this.begin({ type: 'inbound', team: t, ...this.sideSpot(r.x, this.ball.z), shot: 24 }); return; }
      this.jumpBall(r.x); return;
    }
    if (r.type === 'ft') { this.phase = 'ft'; this.ftOf = r.n; this.ftn = 0; this.ftSetup(); return; }
    this.phase = 'inbound'; this.poss = r.team; this.ctl = false; this.front = false; this.t8 = 0; this.shot = r.shot; this.passer = -1; this.hold = true;
    const l = this.team(r.team), th = l.filter((p) => p !== l[0]).sort((a, b) => hyp(a.x - r.x, a.z - r.z) - hyp(b.x - r.x, b.z - r.z))[0];
    this.thrower = th.id; this.ctrl[r.team] = th.id; this.wind = null; this.fetch = -1; this.ball.owner = -1; this.ball.reb = -1;
    for (const p of this.p) { p.lane = 0; p.cut = 0; p.drive = 0; if (!['fall'].includes(p.st)) this.set(p, 'run'); }
    const d = l[0]; const o = opp(r.team); this.ctrl[o] = d.id < 5 ? 5 : 0;
  }
  endPeriod() {
    if (this.ball.st === 'dead') this.ball.t = 0; this.carry = this.fetch = -1; this.wind = null;
    this.phase = 'break'; this.pt = 0; this.ctl = false; this.restart = null; this.ball.shot = null; this.ball.owner = -1; this.ball.st = 'loose'; this.whistled = true;
    if (this.q >= 4 && this.score[0] !== this.score[1]) this.phase = 'over';
  }
  /** 次のクォーターへ。延長は5つ目から */
  nextPeriod() {
    if (this.phase !== 'break') return;
    this.q++; this.byQ.push([0, 0]); this.timeUp = false; this.whistled = false;
    if (this.q === 3) this.dir = [-this.dir[0], -this.dir[1]];
    this.clock = this.q > 4 ? this.otLen() : this.o.minutes * 60;
    if (this.q <= 4 || this.R.id === 'NBA') this.fouls = [0, 0]; // FIBA の延長は、第4クォーターの続きとして数える
    this.lateFouls = [0, 0];
    for (const p of this.p) p.stamina = Math.min(1, p.stamina + 0.35);
    this.ball.x = this.ball.z = 0;
    if (this.R.id === 'NBA' && this.q > 4) { this.jumpBall(0); return; }
    let t: TeamId;
    if (this.R.id === 'NBA') t = this.q === 4 ? this.first : opp(this.first); else { t = this.arrow; this.arrow = opp(t); }
    const own = -this.dir[t] * this.R.hl;
    // NBA は自分の側の端の線から、FIBA は中央の線の延長から
    this.begin({ type: 'inbound', team: t, x: this.R.id === 'NBA' ? own : 0, z: this.R.id === 'NBA' ? 1.8 : -this.R.hw, shot: 24 });
    for (const p of this.p) this.place(p, p.team === t ? own * (0.75 - (p.id % 5) * 0.22) : -own * (0.1 + (p.id % 5) * 0.12), ((p.id % 5) - 2) * 2.4);
    // 投げ入れる選手は、ボールを持って線の近くから始める
    const q = this.restart as Extract<Restart, { type: 'inbound' }> | null; if (q) { const th = this.p[this.thrower]; this.place(th, q.x * 0.88, q.z * 0.8); th.face = atan2(q.z - th.z, q.x - th.x); this.take(th); this.handAt(th); }
  }

  // ───────── 交代
  /** 自分で交代を決めるか（人が動かすチームだけ） */ manual: [boolean, boolean] = [false, false];
  /** 次にボールが止まったときの交代。[下がる選手, 入る選手] の名簿の番号 */ plan: [[number, number][], [number, number][]] = [[], []];
  onCourt(t: TeamId, who: number) { return this.p.some((p) => p.team === t && p.who === who); }
  /** 交代を頼む。どちらかの選手がすでに予定に入っていたら、新しい方にする。頼んだ後は、自動の交代を止める */
  orderSub(t: TeamId, out: number, inn: number): boolean {
    if (this.o.practice || !this.o.teams[t].players[inn] || !this.onCourt(t, out) || this.onCourt(t, inn) || this.out[t].includes(inn)) return false;
    this.plan[t] = [...this.plan[t].filter(([a, b]) => a !== out && b !== inn), [out, inn]]; this.manual[t] = true; return true;
  }
  /** 自動と自分の切り替え。どちらも、まだ入っていない交代は取り消す */
  setManual(t: TeamId, v: boolean) { this.manual[t] = v; this.plan[t] = []; }
  private subs() {
    const flow = this.restart?.type === 'inbound' && this.restart.run; // 得点の後すぐ続くときは、止まったことにしない
    for (const t of [0, 1] as TeamId[]) if (this.plan[t].length && !flow) {
      const wait: [number, number][] = [];
      for (const [a, b] of this.plan[t]) {
        const p = this.p.find((q) => q.team === t && q.who === a); if (!p || this.onCourt(t, b) || this.out[t].includes(b)) continue;
        if (this.restart?.type === 'ft' && this.restart.shooter === p.id && !this.out[t].includes(a)) wait.push([a, b]); else this.sub(p, b); // フリースローを打つ選手は、打ち終わってから
      }
      this.plan[t] = wait;
    }
    for (const t of [0, 1] as TeamId[]) {
      const n = this.team(t).length; if (n < 5) return;
      for (const p of this.team(t)) {
        const gone = this.out[t].includes(p.who);
        if (!gone && (p.stamina > 0.42 || (this.manual[t] && this.human(t)))) continue;
        if (this.restart?.type === 'ft' && this.restart.shooter === p.id && !gone) continue;
        const on = this.team(t).map((q) => q.who), l = this.o.teams[t].players, free = l.map((_, i) => i).filter((i) => !on.includes(i) && !this.out[t].includes(i));
        const big = (i: number) => (l[i].pos === 'C' || l[i].pos === 'PF' ? 1 : 0), rest = (i: number) => this.rest[t][i] ?? 1;
        const best = free.filter((i) => gone || rest(i) > 0.8).sort((a, b) => overall(l[b]) - Math.abs(big(b) - big(p.who)) * 14 - (overall(l[a]) - Math.abs(big(a) - big(p.who)) * 14))[0];
        if (best !== undefined) this.sub(p, best);
      }
      if (this.manual[t] && this.human(t)) continue;
      // 休んだ主力を戻す
      for (const p of this.team(t)) if (p.who >= 5) { const on = this.team(t).map((q) => q.who), s = [0, 1, 2, 3, 4].find((i) => !on.includes(i) && !this.out[t].includes(i) && (this.rest[t][i] ?? 1) > 0.92 && (i === p.id % 5)); if (s !== undefined) this.sub(p, s); }
    }
  }
  rest: [Record<number, number>, Record<number, number>] = [{}, {}];
  sub(p: Player, who: number) { this.ev.push({ type: 'sub', team: p.team, out: p.who, in: who }); this.rest[p.team][p.who] = p.stamina; p.who = who; p.info = this.o.teams[p.team].players[who]; p.stamina = this.rest[p.team][who] ?? 1; }

  // ───────── 反則
  /** d が反則した。shotFoul は 0=シュート中でない */
  foul(d: Player, on: Player, title: string, offense = false) {
    if (this.phase !== 'live' || this.o.practice) return;
    this.count(d, !offense || this.R.offTeam);
    const o = on.team, note = this.foulNote(d), b = this.ball;
    if (offense) { this.bx(d).to++; this.dead(title, note, d.team, { type: 'inbound', team: o, ...this.sideSpot(b.x, b.z), shot: 24 }); return; }
    if (this.penalty(d.team)) this.dead(title, `${note}・フリースロー2本`, d.team, { type: 'ft', team: o, shooter: on.id, n: 2, then: null });
    else this.dead(title, note, d.team, { type: 'inbound', team: o, ...this.sideSpot(b.x, b.z), shot: this.ctl && this.poss === o && b.x * this.dir[o] > 0 ? Math.max(14, this.shot) : 24 });
  }
  foulNote(d: Player) { const n = this.bx(d).pf; return `${d.info.name}　${n}つ目${this.out[d.team].includes(d.who) ? '・退場' : ''}`; }
  count(d: Player, team = true) {
    const b = this.bx(d); b.pf++;
    if (team) { this.fouls[d.team]++; if (this.late()) this.lateFouls[d.team]++; }
    if (b.pf >= this.R.foulOut && !this.out[d.team].includes(d.who)) this.out[d.team].push(d.who);
  }

  // ───────── ボールを持つ
  give(p: Player, dribble = false) {
    const b = this.ball, was = this.ctl ? this.poss : -1, t = p.team;
    if (!this.hold && this.phase === 'live') {
      if (b.reb >= 0) { this.shot = b.reb === t ? 14 : 24; if (!b.shot?.ft) this.bx(p)[b.reb === t ? 'or' : 'dr']++; else this.bx(p)[b.reb === t ? 'or' : 'dr']++; }
      else if (was !== t && (was >= 0 || this.poss !== t)) this.shot = 24;
    }
    if (was !== t || b.reb >= 0) { this.t8 = 0; this.front = false; for (const q of this.p) { q.lane = 0; q.drive = 0; q.cut = 0; q.think = 0.15; } }
    if (this.poss !== t || !this.ctl) { this.screen = [-1, -1]; const o = opp(t); if (this.team(o).length) this.ctrl[o] = this.nearest(p.x, p.z, o)!.id; }
    this.wind = null; this.poss = t; this.ctl = true; this.hold = false; this.ctrl[t] = p.id; this.t5 = 0; this.back = 0;
    Object.assign(b, { st: 'held', owner: p.id, dribble, used: false, phase: 0, last: t, reb: -1, shot: null, to: -1, vx: 0, vy: 0, vz: 0, tried: 0 });
    if (p.x * this.dir[t] > 0) this.front = true;
    p.think = 0.12 + this.rng.next() * 0.2;
  }
  loose(vx: number, vy: number, vz: number, last: TeamId) {
    this.wind = null; const b = this.ball; Object.assign(b, { st: 'loose', owner: -1, vx, vy, vz, last, shot: null, to: -1, t: 0 });
  }
  /** パス */
  pass(p: Player, to: Player, lob: boolean, go = false) {
    const b = this.ball; if (b.owner !== p.id) return;
    if (!go) { if (!this.wind) { this.wind = { to: to.id, lob, t: this.phase === 'inbound' ? WIND : b.dribble ? 0.09 + clamp(1.2 - b.y, 0, 1) * 0.08 : 0.06 }; b.dribble = false; b.used = true; this.set(p, 'pass', 0.5); } return; } // 両手に収め、振りかぶってから投げる
    const thrown = this.phase === 'inbound', d = hyp(to.x - p.x, to.z - p.z);
    this.handAt(p); this.set(p, 'pass', 0.3); p.face = atan2(to.z - p.z, to.x - p.x);
    b.dur = lob ? 0.5 + d * 0.055 : 0.1 + d / (12.5 + this.rt(p, 'pas') * 0.04);
    Object.assign(b, { st: 'pass', owner: -1, from: p.id, to: to.id, t: 0, lob, tried: 0, ax: 0 }); b.vx = b.x; b.vy = Math.max(1.3, b.y); b.vz = b.z; // パス中の v は出発点として使う
    this.passer = p.id; this.passT = 0; this.ev.push({ type: 'pass' });
    if (thrown && this.restart) { this.phase = 'live'; this.hold = true; this.restart = null; this.thrower = -1; this.passer = -1; }
  }

  // ───────── シュート
  /** 0=だれもいない 〜 1=ぴったり守られている */
  contest(p: Player, near = false): number {
    let c = 0; const rx = this.rimX(p.team);
    for (const d of this.p) if (d.team !== p.team && d.st !== 'stagger' && d.st !== 'fall') {
      const e = hyp(d.x - p.x, d.z - p.z); if (e > 2.3) continue;
      const front = ((d.x - p.x) * (rx - p.x) + (d.z - p.z) * -p.z) / (Math.max(0.2, e) * Math.max(0.2, hyp(rx - p.x, p.z)));
      const v = clamp((1.75 - e) / 1.1, 0, 1) * (front > -0.2 || near ? 1 : 0.45) * (d.st === 'block' && d.y > 0.05 ? 0.9 : 0.58) * (0.62 + this.rt(d, 'def') * 0.0045) * (1 + (d.info.cm - p.info.cm) * 0.008);
      c = Math.max(c, v) + Math.min(c, v) * 0.15;
    }
    return clamp(c, 0, 1);
  }
  /** 入る確率。timing は1がふつう */
  chance(p: Player, kind: Shot['kind'], c: number): number {
    const d = this.rimD(p, p.team), three = this.isThree(p.x, p.z, p.team), tired = 0.86 + 0.14 * p.stamina;
    if (kind === 'dunk') return clamp(0.95 - c * 0.26, 0, 0.98);
    if (kind === 'layup') return clamp((0.7 + (this.rt(p, 'ins') - 75) * 0.0045) * (1 - c * 0.42) * tired, 0.05, 0.93);
    const s = this.rt(p, three ? 'tri' : 'mid');
    const base = three ? 0.47 + (s - 78) * 0.0058 - Math.max(0, d - this.R.arc - 0.5) * 0.06 : 0.56 + (s - 78) * 0.0045 - Math.max(0, d - 4) * 0.012 + Math.max(0, 3 - d) * 0.04;
    return clamp(base * (1 - c * 0.5) * tired, 0.01, 0.9);
  }
  canDunk(p: Player) { return this.reach(p) + 0.38 + stat(p.info, 'jmp') * 0.0052 > 3.18; }
  /** シュートを始める */
  shoot(p: Player) {
    const b = this.ball, d = this.rimD(p, p.team), rx = this.rimX(p.team);
    if (b.owner !== p.id || BUSY.includes(p.st) || this.phase !== 'live') return;
    b.used = true; b.dribble = false; p.aim = 0; p.rolled = 0;
    const sp = hyp(p.vx, p.vz), toward = (p.vx * (rx - p.x) + p.vz * -p.z) / Math.max(0.1, sp * d), beyond = this.R.hl - this.R.rim - p.x * this.dir[p.team] < -0.2; // ゴールの裏
    const go = toward > 0.35 && sp > 1.6;
    p.face = atan2(-p.z, rx - p.x); p.ax = p.x; p.az = p.z;
    const lane = this.contest(p);
    if (!beyond && this.canDunk(p) && ((d < 3.9 && go && sp > 3.2) || (d < 1.6 && (this.isUser(p) || this.reach(p) > 2.7))) && lane < (this.isUser(p) ? 0.46 : 0.36)) {
      const l = Math.max(0.5, d); p.bx = rx - ((rx - p.x) / l) * 0.42; p.bz = p.z - (p.z / l) * (l - 0.42); if (d < 0.5) { p.bx = rx - this.dir[p.team] * 0.42; p.bz = 0; }
      this.set(p, 'dunk', clamp(0.42 + d * 0.1, 0.5, 0.8));
    } else if ((d < 3.7 && go) || d < 1.9) {
      const l = Math.max(0.6, d), k = Math.min(l, 0.75); p.bx = rx - ((rx - p.x) / l) * k; p.bz = p.z - (p.z / l) * (l - k); if (beyond) { p.bx = p.x; p.bz = p.z; }
      this.set(p, 'layup', clamp(0.4 + d * 0.1, 0.5, 0.75));
    } else { this.set(p, 'jumper', T_LAND); p.vx *= 0.35; p.vz *= 0.35; }
    // AI は離す瞬間を先に決める
    const sd = 0.075 - this.rt(p, 'mid') * 0.0003; p.think = T_IDEAL + clamp(this.rng.gauss() * sd, -0.2, 0.2);
  }
  /** 手からボールが離れる */
  release(p: Player, kind: Shot['kind'], factor: number, perfect: boolean, ft = false) {
    const b = this.ball, t = p.team, rx = this.rimX(t), d = this.rimD(p, t), c = ft ? 0 : this.contest(p, kind !== 'jumper');
    p.aim = 1; this.handAt(p);
    const three = !ft && this.isThree(p.ax, p.az, t), pts = ft ? 1 : three ? 3 : 2;
    let ch = ft ? this.rt(p, 'ft') / 100 : this.chance(p, kind, c); ch *= factor;
    if (!ft && !this.human(t)) ch *= this.human(opp(t)) ? EASE[this.o.skill].ai : 1; if (!ft && this.isUser(p) && !this.human(opp(t))) ch *= EASE[this.o.skill].fin;
    // シュート中の反則
    let foul = -1;
    if (!ft && !this.o.practice) for (const e of this.p) if (e.team !== t && foul < 0 && e.st !== 'stagger') {
      const g = hyp(e.x - p.x, e.z - p.z); if (g > 0.95) continue;
      if (this.rng.next() < (kind === 'jumper' ? 0.015 : 0.1) + (e.st === 'block' ? 0.07 : 0)) foul = e.id;
    }
    if (foul >= 0) ch *= 0.55;
    // 手元での叩き落とし
    if (!ft && foul < 0) for (const e of this.p) if (e.team !== t && e.st === 'block' && e.y > 0.12) {
      const g = hyp(e.x - p.x, e.z - p.z), high = this.reach(e) + e.y - b.y;
      if (g < (kind === 'jumper' ? 0.95 : 1.15) && high > 0 && this.rng.next() < (kind === 'jumper' ? 0.01 : 0.04) + Math.max(0, this.rt(e, 'blk') - 55) * 0.003 + (this.isUser(e) ? 0.12 : 0)) { this.blocked(e, p, three); return; }
    }
    const make = this.rng.next() < ch, air = !make && !ft && kind === 'jumper' && (factor < 0.4 || c > 0.8) && this.rng.next() < 0.22;
    if (!ft) { const x = this.bx(p); if (foul < 0 || make) { x.fga++; if (three) x.tpa++; } } else this.bx(p).fta++;
    const an = this.rng.next() * Math.PI * 2, off = make ? this.rng.next() * 0.06 : air ? 0.75 : RIM_R + 0.02;
    const near = -this.dir[t] * (air ? 1 : 0);
    const s: Shot = { by: p.id, team: t, pts, make, ft, kind, air, tx: rx + (air ? near * off : cos(an) * off), ty: RIM_Y + (air ? -0.3 : 0), tz: air ? this.rng.range(-0.3, 0.3) : sin(an) * off, foul, perfect, assist: this.passer >= 0 && this.passT < 3 && this.passer !== p.id && this.p[this.passer].team === t ? this.passer : -1, board: kind === 'layup' && Math.abs(p.bz) > 0.35, buzzer: !ft && this.clock < 1 && !this.o.practice, dist: d };
    const T = kind === 'dunk' ? 0.05 : kind === 'layup' ? 0.42 : 0.62 + d * 0.072;
    Object.assign(b, { st: 'shot', owner: -1, shot: s, t: 0, dur: T, last: t, tried: 0, vx: (s.tx - b.x) / T, vz: (s.tz - b.z) / T, vy: (s.ty - b.y + 0.5 * G * T * T) / T });
    if (perfect) this.ev.push({ type: 'perfect' });
    if (foul >= 0) { this.whistled = true; this.count(this.p[foul]); this.ev.push({ type: 'whistle' }); this.say('シューティングファウル', this.foulNote(this.p[foul]), this.p[foul].team); }
  }
  private blocked(e: Player, p: Player, three: boolean) {
    const x = this.bx(p); x.fga++; if (three) x.tpa++; this.bx(e).blk++; p.aim = 1;
    this.ev.push({ type: 'block' }); this.say('ブロック！', e.info.name, e.team);
    const a = atan2(p.z - e.z, p.x - e.x) + this.rng.range(-0.9, 0.9), v = this.rng.range(2, 5); this.loose(cos(a) * v, this.rng.range(0.5, 2), sin(a) * v, e.team);
  }
  private scored(s: Shot) {
    const p = this.p[s.by], x = this.bx(p), t = s.team, b = this.ball;
    this.score[t] += s.pts; this.byQ[this.q - 1][t] += s.pts; x.pts += s.pts;
    if (s.ft) x.ftm++; else { x.fgm++; if (s.pts === 3) x.tpm++; if (s.assist >= 0 && this.p[s.assist].team === t) this.bx(this.p[s.assist]).ast++; }
    for (const q of this.p) this.bx(q).pm += q.team === t ? s.pts : -s.pts;
    this.ev.push({ type: s.kind === 'dunk' ? 'dunk' : 'swish' }, { type: 'score', team: t, id: p.id, pts: s.pts, kind: s.kind, buzzer: s.buzzer, ft: s.ft, dist: s.dist });
    b.st = 'net'; b.t = 0; b.x = this.rimX(t); b.z = 0; b.y = RIM_Y - 0.05; b.vx = this.dir[t] * -0.2; b.vz = 0; b.vy = s.kind === 'dunk' ? -5 : -1.6;
    this.ctl = false;
  }
  /** リングに届いた瞬間の結果 */
  private arrive(s: Shot) {
    const b = this.ball, t = s.team, dead = s.foul >= 0;
    if (s.make) {
      this.scored(s); b.shot = null;
      if (s.ft) return;
      if (dead) this.after({ type: 'ft', team: t, shooter: s.by, n: 1, then: null });
      return;
    }
    if (s.air) { b.st = 'loose'; b.shot = null; b.t = 0; b.last = t; if (dead) this.after({ type: 'ft', team: t, shooter: s.by, n: s.pts, then: null }); else if (this.shot <= 0 && !this.shotOff()) this.turnover(null, '24秒バイオレーション', ''); return; }
    this.ev.push({ type: 'rim' }); if (s.dist > 5 && this.rng.next() < 0.3) this.ev.push({ type: 'board' });
    const a = this.rng.next() < 0.55 ? atan2(b.vz, -b.vx) : atan2(-b.vz, b.vx) * 0.5 + (this.dir[t] > 0 ? Math.PI : 0) + this.rng.range(-1.2, 1.2), v = this.rng.range(1, 3) + s.dist * 0.24;
    let vx = cos(a) * v; if (vx * this.dir[t] > 0) vx *= -0.5; // 板の向こうへは行かない
    this.luck = this.p.map(() => { const u = this.rng.next(); return (u + u * u) * 1.65; }); b.st = 'loose'; b.shot = null; b.t = 0; b.reb = t; b.vx = vx; b.vz = sin(a) * v; b.vy = this.rng.range(1.6, 3.4); b.y = RIM_Y + 0.12; b.last = t; this.ctl = false;
    if (dead) this.after({ type: 'ft', team: t, shooter: s.by, n: s.pts, then: null });
  }
  private after(r: Restart) { this.phase = 'dead'; this.pt = -1.5; this.restart = r; this.ctl = false; this.whistled = true; }

  // ───────── フリースロー
  ftSetup() {
    const r = this.restart as Extract<Restart, { type: 'ft' }>, t = r.team, R = this.R, s = this.dir[t], sh = this.p[r.shooter];
    this.pt = 0; this.poss = t; this.ctl = false; this.shot = 24;
    this.place(sh, s * (R.hl - R.ft - 0.25), 0); sh.face = s > 0 ? 0 : Math.PI; this.ctrl[t] = sh.id;
    const lane = (p: Player, u: number, side: number) => { this.place(p, s * (R.hl - u), side * (R.lane + 0.45)); p.face = side > 0 ? -Math.PI / 2 : Math.PI / 2; };
    const d = this.team(opp(t)).sort((a, b) => b.info.cm - a.info.cm), a = this.team(t).filter((p) => p !== sh).sort((x, y) => y.info.cm - x.info.cm);
    [[2.2, 1], [2.2, -1], [4.3, 1]].forEach(([u, g], i) => d[i] && lane(d[i], u, g)); [[3.25, 1], [3.25, -1]].forEach(([u, g], i) => a[i] && lane(a[i], u, g));
    d.slice(3).concat(a.slice(2)).forEach((p, i) => { this.place(p, s * (R.hl - R.rim - R.arc - 1), [-3, -1, 1, 3][i]); p.face = sh.face; });
    if (d[0]) this.ctrl[opp(t)] = d[0].id;
    this.carry = this.fetch = -1; Object.assign(this.ball, { st: 'held', owner: sh.id, dribble: false, used: true, shot: null, reb: -1, last: t }); sh.think = 0; sh.aim = 0;
  }
  private stepFt(pad: Pad | null, prev: Pad) {
    const r = this.restart as Extract<Restart, { type: 'ft' }>, sh = this.p[r.shooter], b = this.ball;
    if (b.st === 'held') {
      if (sh.st !== 'ftshot') {
        const go = pad ? pad.shoot && !prev.shoot && this.pt > 0.5 : this.pt > 1.5;
        if (go) { this.set(sh, 'ftshot', 0.9); sh.think = T_IDEAL + this.rng.gauss() * 0.035; }
        else if (this.pt > this.R.ftSec && !this.o.practice) { this.say(`${this.R.ftSec}秒バイオレーション`, 'フリースローの時間切れ', r.team); this.ev.push({ type: 'whistle' }); this.bx(sh).fta++; b.st = 'loose'; b.owner = -1; this.ftNext(false); }
      } else if (pad ? !pad.shoot || sh.t > 0.85 : sh.t >= sh.think) {
        const [f, ok] = pad ? this.timing(sh, sh.t) : [1, false]; this.release(sh, 'jumper', ok ? 1.25 : f > 0.9 ? 1.02 : f, ok, true);
      }
    } else if (b.st === 'net' || b.st === 'loose') this.ftNext(b.st === 'net');
  }
  private ftNext(made: boolean) {
    const r = this.restart as Extract<Restart, { type: 'ft' }>, t = r.team;
    if (this.ftn < 0) return;
    this.ftn++;
    if (this.ftn < this.ftOf) { this.pt = -9; this.ftWait = 1.1; return; }
    if (r.then) { this.phase = 'dead'; this.pt = -1; this.restart = r.then; return; }
    if (this.timeUp || this.clock <= 0) { this.phase = 'dead'; this.pt = -1; this.timeUp = true; this.restart = { type: 'jump', x: 0 }; return; }
    this.restart = null; this.phase = 'live';
    if (made) this.madeInbound(t); else { this.hold = false; this.ctl = false; this.whistled = false; this.ftLoose = true; }
  }
  ftWait = 0; /** フリースローのこぼれ球。だれかが触れるまで時計は動かない */ ftLoose = false;
  private madeInbound(t: TeamId) {
    const o = opp(t), stop = this.late(this.q >= 4 ? 2 : 1) && (this.q >= 4 || this.R.stopAll);
    this.begin({ type: 'inbound', team: o, x: this.dir[t] * this.R.hl, z: (this.rng.next() < 0.5 ? -1 : 1) * 2.2, shot: 24, run: !stop });
  }

  /** 離したタイミングの良さ。[倍率, ぴったりか] */
  timing(p: Player, t: number): [number, boolean] {
    const e = Math.abs(t - T_IDEAL), k = { easy: 1.35, normal: 1, hard: 0.8 }[this.o.skill], s = this.rt(p, 'mid') * 0.00018;
    this.lastTiming = t - T_IDEAL; this.timingT = 0; this.timingBy = p.team;
    return e < (0.026 + s) * k ? [1.45, true] : e < (0.07 + s) * k ? [1.08, false] : e < 0.13 * k ? [0.72, false] : [0.34, false];
  }

  // ───────── 1コマ
  step(pads: [Pad | null, Pad | null]) {
    const b = this.ball;
    b.ox = b.x; b.oy = b.y; b.oz = b.z; for (const p of this.p) { p.ox = p.x; p.oy = p.y; p.oz = p.z; }
    this.pt += DT; this.passT += DT; this.timingT += DT;
    if (this.phase === 'over' || this.phase === 'break') { for (const p of this.p) { this.body(p, 0, 0, 0); } this.flight(); return; }
    if (this.phase === 'tip') this.stepTip(pads);
    else if (this.phase === 'dead') { if (this.pt >= 0 && b.st !== 'shot') this.begin(this.restart!); }
    if (this.phase === 'ft') { const t = (this.restart as { team: TeamId }).team; if (this.ftWait > 0) { this.ftWait -= DT; if (this.ftWait < 0.55 && this.carry < 0 && this.ball.st !== 'pass') this.toss(-1, this.p[(this.restart as { shooter: number }).shooter]); if (this.ftWait <= 0) this.ftSetup(); } else this.stepFt(this.human(t) ? pads[t] : null, this.prev[t]); }
    if (this.phase === 'inbound') this.stepInbound();
    for (const t of [0, 1] as TeamId[]) if (this.human(t) && pads[t]) this.user(t, pads[t]!, this.prev[t]);
    think(this, pads); this.mind();
    for (const p of this.p) this.act(p, this.isUser(p) ? pads[p.team] : null);
    this.collide();
    this.flight();
    if (this.phase === 'live') this.watch();
    this.time();
    for (const t of [0, 1] as TeamId[]) if (pads[t]) this.prev[t] = { ...pads[t]! };
  }
  private stepTip(pads: [Pad | null, Pad | null]) {
    const b = this.ball, a = this.p[4], c = this.p[9];
    if (this.pt < 1.4) { b.y = 1.3; return; }
    if (this.pt - DT < 1.4) { b.st = 'loose'; b.vy = 6.9; b.vx = b.vz = 0; b.y = 1.6; b.reb = -1; this.ev.push({ type: 'tipoff' }); this.press = [-1, -1]; }
    for (const t of [0, 1] as TeamId[]) if (this.press[t] < 0 && pads[t]?.shoot && !this.prev[t].shoot) this.press[t] = this.pt;
    const at = 2.45; // この瞬間に叩く
    if (this.pt > at - 0.32 && a.st !== 'block') for (const p of [a, c]) { this.set(p, 'block', 0.8); p.vy = 2.6 + this.rt(p, 'jmp') * 0.011; }
    if (this.pt >= at) {
      const s = ([a, c] as Player[]).map((p, i) => p.info.cm * 0.02 + this.rt(p, 'jmp') * 0.012 + this.rng.next() * 0.6 + (this.human(i as TeamId) ? (this.press[i] > 0 ? 0.55 - Math.min(1, Math.abs(this.press[i] - at + 0.1) * 2.2) : -0.3) : 0));
      const w: TeamId = s[0] >= s[1] ? 0 : 1, to = this.team(w)[0]; this.first = w; if (this.q === 1) this.arrow = opp(w); this.poss = w; this.ctl = false;
      b.st = 'loose'; const T = 0.7; b.vx = (to.x - b.x) / T; b.vz = (to.z - b.z) / T; b.vy = 1.5; b.last = w; b.reb = -1; this.hold = false; this.phase = 'live'; this.shot = 24; this.ev.push({ type: 'catch' });
      this.ctrl[w] = to.id; this.poss = opp(w); // 触れた側が新しく支配する扱いにする
    }
  }
  private stepInbound() {
    const r = this.restart as Extract<Restart, { type: 'inbound' }>, th = this.p[this.thrower], b = this.ball, end = Math.abs(r.x) > this.R.hl - 0.1;
    const sx = end ? (r.x > 0 ? 1 : -1) * (this.R.hl + 0.4) : r.x, sz = end ? r.z : (r.z > 0 ? 1 : -1) * (this.R.hw + 0.4);
    if (b.owner !== th.id) {
      th.tx = sx; th.tz = sz; th.dash = true;
      const ready = hyp(th.x - sx, th.z - sz) < 0.35, settle = r.run ? 0.35 : 1.5;
      if ((ready && this.pt > settle && this.carry === th.id) || this.pt > 5) {
        if (!ready) this.place(th, sx, sz);
        this.carry = this.fetch = -1;
        b.st = 'held'; b.owner = th.id; b.dribble = false; b.used = true; b.last = r.team; b.shot = null; b.reb = -1; this.t5 = 0; th.face = end ? (r.x > 0 ? Math.PI : 0) : r.z > 0 ? -Math.PI / 2 : Math.PI / 2; this.ctrl[r.team] = th.id; th.think = 0.35 + this.rng.next() * 0.5;
      }
      return;
    }
    th.tx = sx; th.tz = sz; this.t5 += DT;
    if (this.wind) return;
    if (this.t5 > 5) this.turnover(th, '5秒バイオレーション', 'スローインの時間切れ');
  }

  /** 止まっているボールを選手が持つ */
  private take(p: Player) { this.carry = p.id; this.fetch = -1; Object.assign(this.ball, { st: 'dead', owner: -1, dribble: false, vx: 0, vy: 0, vz: 0, to: -1 }); }
  /** 止まっている間に、ボールを投げて渡す。from が -1 なら、いまある所から */
  private toss(from: number, to: Player) {
    const b = this.ball; if (from >= 0) { const q = this.p[from]; this.handAt(q); this.set(q, 'pass', 0.3); q.face = atan2(to.z - q.z, to.x - q.x); }
    const d = hyp(to.x - b.x, to.z - b.z); this.carry = this.fetch = -1; Object.assign(b, { st: 'pass', owner: -1, from, to: to.id, t: 0, dur: 0.24 + d * 0.05, lob: true, vx: b.x, vy: b.y, vz: b.z });
  }
  /** 止まっているボールを、だれかが拾って、投げ入れる選手へ渡す */
  private mind() {
    const b = this.ball, r = this.restart; if ((this.phase !== 'dead' && this.phase !== 'inbound') || !r || r.type !== 'inbound' || this.o.practice || b.owner >= 0 || b.st === 'pass' || b.st === 'shot') return;
    const th = this.phase === 'inbound' ? this.p[this.thrower] : null, far = (p: Player) => hyp(b.x - p.x, b.z - p.z);
    if (this.carry >= 0) {
      const c = this.p[this.carry]; if (!th || c === th) return;
      c.tx = c.x; c.tz = c.z; if (this.pt > 0.3) { this.toss(c.id, th); this.ev.push({ type: 'pass' }); }
      return;
    }
    if (this.phase === 'dead' && this.pt < -1.5) return;
    if (th && (r.run || far(th) < 5)) this.fetch = th.id;
    else if (this.fetch < 0 || this.p[this.fetch].st === 'fall' || (th && this.isUser(this.p[this.fetch]))) {
      const l = this.p.filter((p) => p.st !== 'fall' && !(th && this.isUser(p) && p !== th)).sort((p, q) => far(p) - far(q)); this.fetch = l[0]?.id ?? -1;
    }
    const f = this.p[this.fetch]; if (!f) return;
    f.tx = b.x + b.vx * 0.25; f.tz = b.z + b.vz * 0.25; f.dash = far(f) > 1.5;
    if (far(f) < 0.62 && b.y < this.reach(f) * 0.8 && f.y <= 0 && !['fall', 'stagger'].includes(f.st)) { this.take(f); if (f !== th) f.think = 0; }
  }

  /** 人の操作 */
  private user(t: TeamId, d: Pad, v: Pad) {
    const p = this.p[this.ctrl[t]], b = this.ball, hit = (k: 'pass' | 'shoot' | 'move' | 'lob' | 'call') => d[k] && !v[k];
    if (!p) return;
    const m = hyp(d.mx, d.mz);
    this.idle[t] = m > 0.15 ? 0 : this.idle[t] + DT;
    if (this.phase === 'ft' || this.phase === 'dead' || this.phase === 'tip') return;
    if (b.owner === p.id) {
      if (this.wind) return;
      if (hit('pass') || hit('lob')) { if (!SHOOT.includes(p.st) || (p.st === 'jumper' && !p.aim)) { const to = this.target(p, d); if (to) this.pass(p, to, hit('lob')); } }
      else if (this.phase === 'live') {
        if (hit('shoot')) this.shoot(p);
        else if (hit('move')) {
          if (!b.dribble && b.used) this.turnover(p, 'ダブルドリブル', p.info.name);
          else this.trick(p, d.ax || d.mx, d.az || d.mz);
        } else if (hit('call')) { const q = this.team(t).filter((q) => q !== p).sort((a, c) => c.info.cm - a.info.cm)[0]; if (q) { this.screen[t] = q.id; q.cut = 0; } }
      }
      return;
    }
    if (this.poss === t && this.ctl) return;
    // 守り、またはこぼれ球
    if (hit('pass')) { const f = this.owner() ?? b, l = this.team(t).filter((q) => q !== p).sort((a, c) => hyp(a.x - f.x, a.z - f.z) - hyp(c.x - f.x, c.z - f.z)); if (l[0]) this.ctrl[t] = l[0].id; }
    if (BUSY.includes(p.st)) return;
    if (hit('shoot')) this.jump(p);
    else if (hit('move')) this.swipe(p);
    if (hit('call')) this.help[t] = 2.5;
  }
  /** パスの相手。スティックの向きに近い味方、倒していなければ一番空いている味方 */
  target(p: Player, d: Pad | null): Player | null {
    let best: Player | null = null, bs = -1e9; const ux = d ? d.ax || d.az ? d.ax : d.mx : 0, uz = d ? d.ax || d.az ? d.az : d.mz : 0, m = hyp(ux, uz); // 狙いをつけていれば、スティックより先
    for (const q of this.p) if (q.team === p.team && q !== p) {
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.max(0.1, hyp(dx, dz)), e = this.nearest(q.x, q.z, opp(p.team)), open = e ? hyp(e.x - q.x, e.z - q.z) : 4;
      const s = m > 0.25 ? ((dx * ux + dz * uz) / l / m) * 10 - l * 0.12 + Math.min(open, 2.5) * 0.3 : Math.min(open, 4) - l * 0.14 + (q.x - p.x) * this.dir[p.team] * 0.08;
      if (s > bs) { bs = s; best = q; }
    }
    return best;
  }
  jump(p: Player) { if (p.cool > 0) return; this.set(p, 'block', 0.75); p.vy = 2.45 + this.rt(p, 'jmp') * 0.012; p.cool = 0.95; }
  /** スティールの手を出す */
  swipe(p: Player) {
    if (p.cool > 0) return; this.set(p, 'steal', 0.32); p.cool = 0.85;
    const o = this.owner(); if (!o || o.team === p.team || this.phase !== 'live') return;
    const d = hyp(o.x - p.x, o.z - p.z); if (d > 1.35) return;
    p.face = atan2(o.z - p.z, o.x - p.x);
    const r = this.rng.next(), hold = this.ball.dribble ? 0 : -0.05, ch = 0.15 + (this.rt(p, 'stl') - this.rt(o, 'hnd')) * 0.0042 + (o.st === 'move' ? -0.05 : 0) + hold + (o.info.pos === 'C' ? 0.03 : 0);
    if (SHOOT.includes(o.st)) return;
    if (r < clamp(ch, 0.03, 0.4) * this.grip(p)) {
      this.bx(p).stl++; this.bx(o).to++; this.ev.push({ type: 'catch' }); this.say('スティール！', p.info.name, p.team);
      this.set(o, 'stagger', 0.45); const a = p.face + Math.PI + this.rng.range(-0.8, 0.8); this.loose(cos(a) * 2.6, 1, sin(a) * 2.6, p.team); this.ball.reb = -1; p.cool = 0;
    } else if (r > 1 - (0.09 + (d < 0.8 ? 0.04 : 0)) && !this.o.practice) this.foul(p, o, 'リーチング');
  }
  private grip(p: Player) { return this.human(p.team) && !this.human(opp(p.team)) ? EASE[this.o.skill].steal : 1; }
  /** ドリブル技 */
  trick(p: Player, ax: number, az: number) {
    if (p.cool > 0 || BUSY.includes(p.st) || p.st === 'move') return;
    const l = hyp(ax, az), rx = this.rimX(p.team);
    if (l < 0.2) { const a = atan2(-p.z, rx - p.x) + p.side * 1.2; ax = cos(a); az = sin(a); } else { ax /= l; az /= l; }
    this.ball.dribble = true; p.side = -p.side; this.set(p, 'move', 0.36); p.bx = ax; p.bz = az; p.cool = 0.75; this.ev.push({ type: 'squeak' }, { type: 'dribble' });
    for (const d of this.p) if (d.team !== p.team && hyp(d.x - p.x, d.z - p.z) < 1.9 && !BUSY.includes(d.st)) {
      const ch = 0.3 + (this.rt(p, 'hnd') - this.rt(d, 'def')) * 0.007 - (this.isUser(d) ? 0.08 : 0);
      if (this.rng.next() < ch) this.set(d, 'stagger', this.rng.next() < 0.12 ? 0.95 : 0.5);
      else if (hyp(d.x - p.x, d.z - p.z) < 0.9 && this.rng.next() < 0.05 + (this.rt(d, 'stl') - this.rt(p, 'hnd')) * 0.002) { this.bx(d).stl++; this.bx(p).to++; this.loose(d.vx - ax * 1.5, 1, d.vz - az * 1.5, d.team); this.say('スティール！', d.info.name, d.team); return; }
    }
  }

  /** 選手1人の動作と移動 */
  private act(p: Player, pad: Pad | null) {
    const b = this.ball, own = b.owner === p.id; p.t += DT; p.cool = Math.max(0, p.cool - DT);
    if (this.wind && own) { const w = this.wind; if (p.st !== 'pass') this.wind = null; else if (p.t >= w.t) { this.wind = null; this.pass(p, this.p[w.to], w.lob, true); } }
    let wx = 0, wz = 0, top = 0, dash = false; const spd = (4.35 + this.rt(p, 'spd') * 0.0125) * (0.84 + 0.16 * p.stamina), sprint = 1.32;
    const auto = !pad || (!own && this.idle[p.team] > 0.3 && !(this.poss === p.team && this.ctl)) || this.phase === 'inbound' && this.thrower === p.id && !own || this.phase === 'dead';
    if (auto) { const dx = p.tx - p.x, dz = p.tz - p.z, l = hyp(dx, dz); if (l > 0.12) { const k = Math.min(1, l * 1.6); wx = (dx / l) * k; wz = (dz / l) * k; dash = p.dash && l > 1; } }
    else { wx = pad!.mx; wz = pad!.mz; dash = pad!.dash; }
    if (this.phase === 'ft' || this.phase === 'tip') { wx = wz = 0; }
    top = spd * (dash && p.stamina > 0.08 ? sprint : 0.86);
    const tight = pad?.lob && !own;
    switch (p.st) {
      case 'jumper': {
        wx = wz = 0; if (p.t >= 0.16 && p.t - DT < 0.16) p.vy = 2.7;
        if (!p.aim && own) {
          if (pad) {
            if (!pad.shoot) { if (p.t < 0.13) { this.set(p, 'fake', 0.34); break; } const [f, ok] = this.timing(p, p.t); this.release(p, 'jumper', f, ok); }
            else if (p.t >= T_LAND - DT) { this.set(p, 'run'); this.turnover(p, 'トラベリング', '打たずに着地した'); return; }
          } else if (p.t >= p.think || p.t > T_LAND - 0.05) this.release(p, 'jumper', 1, Math.abs(p.think - T_IDEAL) < 0.01);
        }
        if (p.t >= p.dur) this.set(p, 'run'); break;
      }
      case 'layup': case 'dunk': {
        const u = clamp(p.t / p.dur, 0, 1), dunk = p.st === 'dunk', at = dunk ? 0.86 : 0.62, h = dunk ? 3.18 - palm(p) : 0.5, k = Math.min(1, u / 0.86);
        const x = p.ax + (p.bx - p.ax) * k, z = p.az + (p.bz - p.az) * k; p.vx = (x - p.x) / DT; p.vz = (z - p.z) / DT; p.x = x; p.z = z;
        p.y = u < 0.2 ? 0 : dunk ? h * sin((Math.PI / 2) * Math.min(1, (u - 0.2) / 0.62)) : h * sin((Math.PI * (u - 0.2)) / 0.8); p.vy = 0;
        if (!p.aim && own && u >= at) { this.release(p, dunk ? 'dunk' : 'layup', 1, false); if (this.ball.st === 'shot' && dunk) { this.set(p, 'hang', 0.42); break; } }
        if (u >= 1) { p.vx *= 0.4; p.vz *= 0.4; this.set(p, 'run'); }
        this.edge(p); return;
      }
      case 'hang': p.vx = p.vz = 0; p.y += (3.08 - palm(p) - p.y) * 0.12; if (p.t >= p.dur) { p.vy = -0.5; this.set(p, 'run'); } p.vy = p.t < p.dur ? 0 : p.vy; if (p.t < p.dur) return; break;
      case 'ftshot': wx = wz = 0; if (p.t >= p.dur) this.set(p, 'run'); break;
      case 'block': wx *= 0.35; wz *= 0.35; if (p.t >= p.dur && p.y <= 0) this.set(p, 'run'); break;
      case 'pass': case 'steal': case 'fake': top *= 0.45; if (p.t >= p.dur) this.set(p, 'run'); break;
      case 'stagger': top *= 0.18; if (p.t >= p.dur) this.set(p, 'run'); break;
      case 'fall': wx = wz = 0; if (p.t >= p.dur) this.set(p, 'run'); break;
      case 'move': wx = p.bx; wz = p.bz; top = spd * 1.42; if (p.t >= p.dur) this.set(p, 'run'); break;
      default:
    }
    const m = hyp(wx, wz); if (m > 1) { wx /= m; wz /= m; }
    if (own) {
      if (this.phase === 'inbound') { wx = wz = 0; }
      else if (b.used && !b.dribble) { // ドリブルを終えた後は、軸足から離れられない
        top = 1.1; if (p.st === 'run' && m > 0.5 && pad) { this.line += DT; if (this.line > 0.75) { this.line = 0; this.turnover(p, 'トラベリング', p.info.name); return; } }
      } else if (!b.dribble && m > 0.3 && p.st === 'run') { b.dribble = true; b.phase = 0; this.line = 0; }
      if (b.dribble) top *= 0.9 + this.rt(p, 'hnd') * 0.0006;
      // 体を寄せられると遅くなる
      for (const d of this.p) if (d.team !== p.team && hyp(d.x - p.x, d.z - p.z) < 0.95 && d.st === 'run') { const f = ((d.x - p.x) * wx + (d.z - p.z) * wz); if (f > 0.2 && p.st !== 'move') top *= this.isUser(d) && this.press[d.team] ? 0.5 : 0.62; }
    }
    if (tight) { this.press[p.team] = 1; const o = this.owner(); if (o && o.team !== p.team) { const rx = this.rimX(o.team), l = Math.max(0.3, hyp(rx - o.x, o.z)), gx = o.x + ((rx - o.x) / l) * 0.85, gz = o.z - (o.z / l) * 0.85, e = hyp(gx - p.x, gz - p.z); if (e < 4) { const k = Math.min(1, e * 2.4) / Math.max(0.05, e); wx = wx * 0.35 + (gx - p.x) * k; wz = wz * 0.35 + (gz - p.z) * k; top = spd * 1.08; } } } else if (pad) this.press[p.team] = 0;
    const run = dash && m > 0.4 && top > spd; p.run = run;
    const drain = run ? 0.024 : m > 0.4 ? 0.0035 : -0.012; p.stamina = clamp(p.stamina - drain * DT * (1.5 - this.rt(p, 'sta') * 0.007) * (180 / Math.max(120, this.o.minutes * 60)) * 1.1, 0.05, 1);
    this.body(p, wx * top, wz * top, p.y > 0 ? 3 : 24);
    // 向き
    const sp = hyp(p.vx, p.vz), o = this.owner(); let f = p.face;
    if (SHOOT.includes(p.st)) f = atan2(-p.z, this.rimX(p.team) - p.x);
    else if (own && this.phase === 'live' && sp < 1) f = atan2(-p.z, this.rimX(p.team) - p.x);
    else if (o && o.team !== p.team && hyp(o.x - p.x, o.z - p.z) < 5 && this.phase === 'live') f = atan2(o.z - p.z, o.x - p.x);
    else if (sp > 0.7) f = atan2(p.vz, p.vx); else if (this.phase !== 'ft' && this.phase !== 'tip') f = atan2(b.z - p.z, b.x - p.x);
    let turn = 11; if (p.st === 'pass' && !own) f = p.face; // 投げた方を向いたまま
    if (this.wind && own) { const q = this.p[this.wind.to]; f = atan2(q.z - p.z, q.x - p.x); turn = 20; }
    else if (b.st === 'pass' && b.to === p.id && b.dur - b.t < 0.45) { // 受ける前に、飛んでくる方へ体を向ける。走りながらなら、横を向くくらいまで
      const a = atan2(b.vz - p.z, b.vx - p.x); f = sp > 2.2 ? atan2(p.vz, p.vx) + clamp(angDiff(a, atan2(p.vz, p.vx)), -1.3, 1.3) : a; turn = 16;
    } else if (this.phase === 'inbound' && p.id === this.thrower && !this.wind && (own || (this.carry === p.id && hyp(p.tx - p.x, p.tz - p.z) < 0.9))) { f = atan2(-p.z * 0.6, p.x * (Math.abs(p.x) > this.R.hl ? 0.5 : 0.9) - p.x); turn = 12; // 線の外では、コートの方を向く
    } else if (this.carry === p.id && this.phase === 'inbound' && p.id !== this.thrower) { const q = this.p[this.thrower]; f = atan2(q.z - p.z, q.x - p.x); turn = 18; }
    p.face += angDiff(f, p.face) * Math.min(1, turn * DT);
  }
  private body(p: Player, vx: number, vz: number, acc: number) {
    const dx = vx - p.vx, dz = vz - p.vz, l = hyp(dx, dz), a = acc * DT; if (l > a) { p.vx += (dx / l) * a; p.vz += (dz / l) * a; } else { p.vx = vx; p.vz = vz; }
    p.x += p.vx * DT; p.z += p.vz * DT;
    if (p.y > 0 || p.vy > 0) { p.vy -= G * DT; p.y += p.vy * DT; if (p.y <= 0) { p.y = 0; p.vy = 0; } }
    this.edge(p);
  }
  private edge(p: Player) {
    const R = this.R, own = this.ball.owner === p.id && this.phase === 'live', out = p.id === this.fetch || p.id === this.carry ? 2.2 : this.phase === 'inbound' && p.id === this.thrower ? 0.6 : own ? -0.12 : 0.5;
    const x = clamp(p.x, -R.hl - out, R.hl + out), z = clamp(p.z, -R.hw - out, R.hw + out);
    if (own && (x !== p.x || z !== p.z) && !SHOOT.includes(p.st)) { this.line += DT; if (this.line > 0.45 && this.isUser(p)) { this.line = 0; this.turnover(p, 'アウト・オブ・バウンズ', p.info.name); } }
    p.x = x; p.z = z;
  }
  /** 体のぶつかり合い */
  private collide() {
    const o = this.owner();
    for (let i = 0; i < this.p.length; i++) for (let j = i + 1; j < this.p.length; j++) {
      const a = this.p[i], c = this.p[j], dx = c.x - a.x, dz = c.z - a.z, d = hyp(dx, dz), min = 0.66;
      if (d >= min || this.phase === 'ft' || this.phase === 'tip' || Math.abs(a.y - c.y) > 1) continue;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0, k = min - d;
      const air = (p: Player) => p.st === 'layup' || p.st === 'dunk' || p.st === 'hang', wa = air(a) ? 0 : air(c) ? 1 : 0.5, wc = air(c) ? 0 : air(a) ? 1 : 0.5;
      a.x -= nx * k * wa; a.z -= nz * k * wa; c.x += nx * k * wc; c.z += nz * k * wc;
      // ドリブルで突っ込んだときの判定
      if (o && this.phase === 'live' && a.team !== c.team && (a === o || c === o) && o.st !== 'fake' && !SHOOT.includes(o.st)) {
        const e = a === o ? c : a, s = a === o ? 1 : -1, into = (o.vx * nx + o.vz * nz) * s; if (into < 2.6 || o.rolled > this.pt) continue;
        o.rolled = this.pt + 1.2; const still = hyp(e.vx, e.vz) < 0.9, r = this.rng.next();
        if (still && this.rimD(e, o.team) > this.R.ra && r < 0.07) { this.set(e, 'fall', 1.1); this.foul(o, e, 'チャージング', true); return; }
        if (!still && r < 0.055) { this.foul(e, o, 'ブロッキング'); return; }
        o.vx *= 0.45; o.vz *= 0.45;
      }
    }
  }
  /** 手の位置にボールを置く */
  handAt(p: Player) {
    const b = this.ball, h = this.reach(p) / 2.6, f = p.face, cx = cos(f), cz = sin(f), sx = -cz * p.side, sz = cx * p.side; let fw = 0.36, sd = 0, y = 1.18 * h;
    if (p.st === 'jumper' || p.st === 'ftshot') { const u = clamp(p.t / 0.3, 0, 1); fw = 0.36 - 0.12 * u; y = (1.2 + 0.95 * u) * h; sd = 0.1 * u; }
    else if (p.st === 'layup') { const u = clamp(p.t / p.dur / 0.6, 0, 1); fw = 0.4; y = (1.15 + 1.25 * u * u) * h; sd = 0.16; }
    else if (p.st === 'dunk') { const u = clamp(p.t / p.dur / 0.85, 0, 1); const k = Math.min(1, u * 1.5); fw = 0.2 + 0.14 * u; y = 1.1 * h * (1 - k) + palm(p) * k; sd = 0.1; }
    else if (p.st === 'fake') { const u = sin(Math.PI * clamp(p.t / p.dur, 0, 1)); y = (1.18 + 0.75 * u) * h; fw = 0.32; }
    else if (this.phase === 'inbound' && b.owner === p.id) { // 胸の上に構え、頭の上まで引いてから、前へ押し出す
      const k = clamp(this.t5 / 0.25, 0, 1); y = (1.18 + 0.27 * k) * h;
      if (this.wind) { const u = clamp(p.t / this.wind.t, 0, 1), a = Math.min(1, u / 0.55), c = clamp((u - 0.55) / 0.45, 0, 1); y += ((2.2 + (2.02 - 2.2) * c) * h - y) * a; fw = 0.36 - 0.28 * a + 0.44 * c; }
    }
    else if (p.st === 'pass' && this.wind) { fw = 0.36 + 0.14 * clamp(p.t / this.wind.t, 0, 1); y = 1.2 * h; }
    else if (b.dribble) {
      const mv = p.st === 'move', bounce = Math.abs(cos(b.phase * Math.PI)); fw = 0.34 + hyp(p.vx, p.vz) * 0.05; sd = mv ? 0.38 * (2 * clamp(p.t / p.dur, 0, 1) - 1) : 0.36; y = BALL_R + bounce * (mv ? 0.5 : 0.84) * h;
    }
    b.x = p.x + cx * fw + sx * sd; b.z = p.z + cz * fw + sz * sd; b.y = p.y + y;
  }
  /** ボールの動き */
  private flight() {
    const b = this.ball; b.t += DT;
    if (b.st === 'held') {
      const p = this.p[b.owner]; if (b.dribble) { const a = b.phase; b.phase += DT * (2.1 + hyp(p.vx, p.vz) * 0.13 + (p.st === 'move' ? 1.4 : 0)); if (Math.floor(a + 0.5) !== Math.floor(b.phase + 0.5)) this.ev.push({ type: 'dribble', v: hyp(p.vx, p.vz) }); }
      this.handAt(p); return;
    }
    if (b.st === 'dead') { if (this.carry >= 0) this.handAt(this.p[this.carry]); return; }
    if (b.st === 'pass') { if (this.phase === 'live') this.passFly(); else this.tossFly(); return; }
    if (b.st === 'shot') {
      const s = b.shot!; b.vy -= G * DT; b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
      if (!s.ft && s.foul < 0 && s.kind !== 'dunk') for (const e of this.p) if (e.st === 'block' && e.y > 0.08 && !(b.tried & (1 << e.id))) {
        const hy = this.reach(e) + e.y, d = hyp(e.x - b.x, e.z - b.z); if (d > 0.5 || Math.abs(hy - b.y) > 0.32) continue;
        b.tried |= 1 << e.id;
        if (b.vy > 0 && e.team !== s.team) { if (this.rng.next() < 0.05 + Math.max(0, this.rt(e, 'blk') - 55) * 0.0035 + (this.isUser(e) ? 0.15 : 0)) { this.bx(this.p[s.by]).fga--; if (s.pts === 3) this.bx(this.p[s.by]).tpa--; this.blocked(e, this.p[s.by], s.pts === 3); return; } }
        else if (b.vy < 0 && b.y > RIM_Y - 0.15 && b.t < b.dur - 0.02) { this.goaltend(e, s); return; }
      }
      if (b.t >= b.dur) this.arrive(s);
      return;
    }
    // こぼれ球と、網を抜けたボール
    b.vy -= G * DT; b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
    if (b.st === 'net' && b.t < 0.22) { b.vy = Math.max(b.vy, -3.2); }
    const bx = this.R.hl - 1.22 - BALL_R; // 板
    if (Math.abs(b.x) > bx && Math.abs(b.ox) <= bx && Math.abs(b.z) < 0.9 && b.y > 2.9 && b.y < 4) { b.vx = -b.vx * 0.55; b.x = (b.x > 0 ? 1 : -1) * bx; this.ev.push({ type: 'board' }); }
    if (b.y < BALL_R) { b.y = BALL_R; if (b.vy < -0.9) this.ev.push({ type: 'dribble', v: -b.vy }); b.vy = b.vy < -0.9 ? -b.vy * 0.68 : 0; b.vx *= 0.86; b.vz *= 0.86; }
    if (this.phase !== 'live') { // 止まっている間は、客席の手前で跳ね返す
      const ex = this.R.hl + 2, ez = this.R.hw + 1.7; if (Math.abs(b.x) > ex) { b.x = b.x > 0 ? ex : -ex; b.vx *= -0.4; } if (Math.abs(b.z) > ez) { b.z = b.z > 0 ? ez : -ez; b.vz *= -0.4; }
    }
    if (this.phase === 'live' && b.st === 'net' && b.t > 0.3) { if (this.o.practice) { this.shot = 24; b.st = 'loose'; b.reb = -1; this.poss = 0; } else if (this.timeUp) this.endPeriod(); else this.madeInbound(this.dir[0] * b.x > 0 ? 0 : 1); return; }
    if (this.phase !== 'live' || b.st !== 'loose') return;
    this.grab();
  }
  private goaltend(e: Player, s: Shot) {
    const b = this.ball;
    if (e.team === s.team) { this.turnover(e, 'ゴールテンディング', `${e.info.name}　攻撃側なので得点なし`); return; }
    this.ev.push({ type: 'whistle' }); this.say('ゴールテンディング', `${e.info.name}　${s.pts}点が認められる`, e.team);
    s.make = true; s.assist = -1; this.scored(s); b.shot = null; b.y = 2.6;
  }
  /** こぼれ球を取る */
  private grab() {
    const b = this.ball; let best: Player | null = null, bs = -1, second: Player | null = null;
    if (b.t < 0.12) return;
    if (Math.abs(b.x) > this.R.hl + BALL_R || Math.abs(b.z) > this.R.hw + BALL_R) {
      if (this.o.practice) { this.practiceReset(); return; }
      const t = opp(b.last), end = Math.abs(b.x) > this.R.hl + BALL_R, x = b.x > 0 ? this.R.hl : -this.R.hl;
      this.dead('アウト・オブ・バウンズ', `${this.o.teams[t].short}ボール`, -1, { type: 'inbound', team: t, x: end ? x : clamp(b.x, -this.R.hl + 1, this.R.hl - 1), z: end ? (b.z > 0 ? 1 : -1) * Math.max(2.2, Math.abs(b.z)) : (b.z > 0 ? 1 : -1) * this.R.hw, shot: b.reb === t ? 14 : t === this.poss && this.ctl ? this.shot : 24 }, 1.4);
      return;
    }
    for (const p of this.p) {
      if (['stagger', 'fall', 'hang', 'layup', 'dunk'].includes(p.st) && p.t < p.dur) continue; if (p.st === 'jumper' && p.t < T_LAND - 0.05) continue;
      const d = hyp(b.x - p.x, b.z - p.z); if (d > 0.85 || b.y > this.reach(p) * 0.97 + p.y) continue;
      if (b.vy > 1.2 && b.y > 2.2) continue;
      const s = 1.5 - d + (b.reb >= 0 ? (b.reb !== p.team ? 1.1 : 0) + (this.luck[p.id] ?? 0) * 1.3 : 0) + this.rt(p, 'reb') * 0.006 + this.rng.next() * 0.5 + p.y * 0.4; if (s > bs) { second = best; bs = s; best = p; } else if (!second) second = p;
    }
    if (!best) return;
    // 同時につかんだらジャンプボール
    if (second && second.team !== best.team && !this.o.practice && b.y < 1.1 && this.rng.next() < 0.05) { this.dead('ジャンプボール', 'ボールを同時につかんだ', -1, { type: 'jump', x: Math.abs(b.x) < 5 ? 0 : (b.x > 0 ? 1 : -1) * (this.R.hl - this.R.ft) }); return; }
    if (second && b.reb >= 0 && !this.o.practice && second.team !== best.team && this.rng.next() < 0.03) { this.ctl = false; this.foul(second, best, 'ルーズボールファウル'); return; }
    if (!this.ctl || this.poss !== best.team) this.ev.push({ type: 'catch' });
    this.ftLoose = false; this.give(best); this.check(best);
  }
  /** 受け手の手が待つ所 */
  private mitt(p: Player) { return { x: p.x + cos(p.face) * 0.36, y: p.y + 1.18 * (this.reach(p) / 2.6), z: p.z + sin(p.face) * 0.36 }; }
  private tossFly() {
    const b = this.ball, to = this.p[b.to], u = clamp(b.t / b.dur, 0, 1), g = this.mitt(to);
    b.x = b.vx + (g.x - b.vx) * u; b.z = b.vz + (g.z - b.vz) * u; b.y = b.vy + (g.y - b.vy) * u + 4 * (0.1 + b.dur * 0.5) * u * (1 - u);
    if (u >= 1) this.take(to);
  }
  private passFly() {
    const b = this.ball, to = this.p[b.to], u = clamp(b.t / b.dur, 0, 1), g = this.mitt(to), hy = g.y;
    const h = b.lob ? 1.5 + b.dur * 0.7 : 0.08, px = b.x, pz = b.z;
    b.x = b.vx + (g.x - b.vx) * u; b.z = b.vz + (g.z - b.vz) * u; b.y = b.vy + (hy - b.vy) * u + 4 * h * u * (1 - u);
    if (b.t > 0.05) for (const e of this.p) if (e.team !== this.poss && !(b.tried & (1 << e.id)) && !['stagger', 'fall'].includes(e.st)) {
      const d = hyp(e.x - b.x, e.z - b.z); if (d > 0.6 || b.y > this.reach(e) + e.y) continue;
      b.tried |= 1 << e.id;
      const ch = 0.1 + (this.rt(e, 'stl') - this.rt(this.p[b.from], 'pas')) * 0.004 + (e.st === 'steal' ? 0.25 : 0) - (hyp(to.x - e.x, to.z - e.z) < 0.9 ? 0.1 : 0);
      if (this.rng.next() < ch * this.grip(e)) {
        if (this.p[b.from].team === this.poss) this.bx(this.p[b.from]).to++; this.bx(e).stl++; this.hold = false; this.say('パスカット！', e.info.name, e.team);
        if (this.rng.next() < 0.6) { b.reb = -1; this.give(e); this.ev.push({ type: 'catch' }); } else this.loose((b.x - px) * 18, 1.5, (b.z - pz) * 18, e.team);
        return;
      }
    }
    if (u >= 1) { this.ev.push({ type: 'catch' }); if (['stagger', 'fall'].includes(to.st)) { this.loose(0, 1, 0, to.team); return; } if (!this.hold && this.ctl && this.poss === to.team) { const f = this.front; b.st = 'held'; b.owner = to.id; b.dribble = false; b.used = false; b.phase = 0; b.last = to.team; this.ctrl[to.team] = to.id; this.front = f; this.t5 = 0; this.back = 0; to.think = 0.15 + this.rng.next() * 0.2; } else { const s = this.shot; b.reb = -1; this.give(to); this.shot = s; } this.line = 0; this.check(to); }
  }
  /** バックコート */
  private check(p: Player) {
    const f = p.x * this.dir[p.team] > 0; if (this.o.practice) { this.front = true; return; }
    if (this.front && !f && this.ctl) this.turnover(p, 'バックコート', p.info.name, true); else if (f) this.front = true;
  }

  // ───────── 時間の反則と時計
  private watch() {
    const o = this.owner(), t = this.poss, R = this.R;
    if (this.hold || this.whistled) return;
    if (o) {
      const x = o.x * this.dir[t];
      if (this.front && x < -0.25 && !this.o.practice) { this.turnover(o, 'バックコート', o.info.name, true); return; }
      if (x > 0.45) this.front = true;
      const e = this.nearest(o.x, o.z, opp(t)), close = !!e && hyp(e.x - o.x, e.z - o.z) < 1;
      if (R.held5 && !this.ball.dribble && close) { this.t5 += DT; if (this.t5 > 5) { this.turnover(o, '5秒バイオレーション', '守られたまま、ボールを持ちすぎた'); return; } } else this.t5 = 0;
      const u = R.hl - x, away = cos(o.face) * (this.rimX(t) - o.x) + sin(o.face) * -o.z < 0;
      if (R.back5 && this.ball.dribble && u < R.ft && away) { this.back += DT; if (this.back > 5) { this.turnover(o, '5秒バイオレーション', 'リングを背にしたドリブル'); return; } } else this.back = 0;
    }
    if (this.o.practice) return;
    if (this.ctl && !this.front) { this.t8 += DT; if (this.t8 > 8) { this.turnover(o, '8秒バイオレーション', 'フロントコートへ運べなかった', true); return; } }
    if (this.ctl && this.front && this.ball.st !== 'shot') for (const p of this.p) {
      const off = p.team === t;
      if (!this.inLane(p.x, p.z, t) || SHOOT.includes(p.st)) { p.lane = 0; continue; }
      if (off) { p.lane += DT; if (p.lane > 3) { this.turnover(p, '3秒バイオレーション', p.info.name); return; } }
      else if (R.def3) {
        const guard = this.p.some((q) => q.team === t && hyp(q.x - p.x, q.z - p.z) < 1.5) || (o && this.man(p) === o); p.lane = guard ? 0 : p.lane + DT;
        if (p.lane > 3) { p.lane = 0; const s = this.team(t).sort((a, b) => this.rt(b, 'ft') - this.rt(a, 'ft'))[0]; this.dead('ディフェンス3秒', `${p.info.name}　テクニカルファウル`, p.team, { type: 'ft', team: t, shooter: s.id, n: 1, then: { type: 'inbound', team: t, ...this.sideSpot(this.ball.x, this.ball.z), shot: Math.max(14, this.shot) } }); return; }
      }
    } else for (const p of this.p) p.lane = 0;
  }
  private time() {
    if (this.o.practice) return;
    const run = (this.phase === 'live' && !this.hold && !this.whistled && !this.ftLoose && this.ball.st !== 'net') || (this.phase === 'live' && !this.hold && this.ball.st === 'net' && !this.late(this.q >= 4 ? 2 : 1)) || (this.phase === 'inbound' && this.restart?.type === 'inbound' && !!this.restart.run) || (this.phase === 'live' && this.hold && this.clockRun);
    if (this.phase === 'inbound') this.clockRun = this.restart?.type === 'inbound' && !!this.restart.run;
    if (!run || this.timeUp) return;
    for (const p of this.p) this.bx(p).min += DT;
    for (const t of [0, 1] as TeamId[]) for (const k in this.rest[t]) this.rest[t][k] = Math.min(1, this.rest[t][k] + DT * 0.012);
    const b = this.ball;
    if (!this.hold && this.phase === 'live' && (this.ctl || b.st === 'shot') && !this.shotOff()) {
      this.shot -= DT;
      if (this.shot <= 0) { this.shot = 0; if (b.st !== 'shot') { this.ev.push({ type: 'shotclock' }); this.turnover(o2(this), '24秒バイオレーション', '時間内に打てなかった'); return; } }
    }
    this.clock -= DT;
    if (this.clock <= 0) { this.clock = 0; this.timeUp = true; this.ev.push({ type: 'buzzer' }); if (b.st !== 'shot' && b.st !== 'net') this.endPeriod(); }
  }
  clockRun = false;
  /** 時間切れの後、打ったシュートの行方が決まったか */
  settle() { if (this.timeUp && this.phase === 'live' && this.ball.st !== 'shot' && this.ball.st !== 'net') this.endPeriod(); }
}
const o2 = (m: Match) => m.owner();

/** 保存と復元。試合の状態はすべてふつうの値なので、そのまま文字にできる */
export const freeze = (m: Match) => JSON.stringify({ ...m, R: undefined, ev: [], rng: m.rng.s });
export function thaw(s: string): Match { const d = JSON.parse(s) as Match & { rng: number }, m = new Match(d.o); const r = d.rng as unknown as number; Object.assign(m, d, { R: RULES[d.o.rules], rng: new Rng(0), ev: [] }); m.rng.s = r; return m; }
