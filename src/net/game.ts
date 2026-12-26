import { freeze, Match, thaw } from '../sim/match.ts';
import type { Opts, TeamId } from '../sim/types.ts';
import { Lockstep, type Cmd, type Frame } from './lockstep.ts';

/** 始まる前の紹介のコマ数、一時停止などで待つ上限（1分）、合間の画面を出すまでの秒数 */
const INTRO = 150, LIMIT = 60 * 60, REST = 1.8;

/** オンライン対戦の1試合。画面には触れず、同じ順番の操作からは必ず同じ結果になる */
export class NetGame {
  ls: Lockstep;
  match: Match;
  /** 一時停止を開いている側 */
  busy: [boolean, boolean] = [false, false];
  /** クォーターの合間に「次へ」を押した側 */
  ready: [boolean, boolean] = [false, false];
  wait = 0;
  /** 試合の内容が進んだコマか（録画や演出のため） */
  moved = false;
  /** そろえ直しの途中。相手から状態が届くまで進めない */
  holding = false;
  resyncs = 0;
  private syncing = false;
  private snap: { f: number; s: string } | null = null;
  /** 状態を相手へ送る（部屋を作った側だけが使う） */
  sendSnap: (f: number, s: string) => void = () => {};
  /** そろえ直しで試合が入れ替わったとき */
  onSwap: () => void = () => {};
  onCmd: (by: TeamId, c: Cmd) => void = () => {};

  constructor(me: TeamId, id: number, o: Opts, rtt = 60) {
    this.ls = new Lockstep(me, id, rtt);
    this.match = new Match({ ...o, humans: [true, true], skill: 'normal' });
  }
  get intro() { return Math.max(0, INTRO - this.ls.frame) / 60; }
  get paused() { return this.busy[0] || this.busy[1]; }
  get over() { return this.match.phase === 'over'; }
  /** 両者が「次へ」を押すのを待つ場面か */
  get waiting() { return this.match.phase === 'break' && this.match.pt > REST; }
  canStep() { return !this.holding && this.ls.ready(); }

  step() {
    const fr = this.ls.take();
    this.moved = false;
    let sync = false;
    for (const { by, c } of fr.cmds) { if (c.k === 'sync') sync ||= by === 0; else this.apply(by, c); this.onCmd(by, c); }
    this.advance(fr);
    if (fr.f % 30 === 0) this.ls.check(fr.f, this.hash());
    if (this.ls.desync && this.ls.me === 0 && !sync && !this.syncing) { this.syncing = true; this.ls.command({ k: 'sync' }); }
    if (sync) this.sync(fr.f);
  }
  private advance(fr: Frame) {
    const m = this.match;
    if (fr.f < INTRO) return;
    if (this.paused && !this.over) { if (++this.wait >= LIMIT) { this.busy = [false, false]; this.wait = 0; } return; }
    if (this.waiting) {
      if (!(this.ready[0] && this.ready[1]) && ++this.wait < LIMIT) return;
      this.ready = [false, false]; this.wait = 0; m.nextPeriod();
      return;
    }
    this.moved = true;
    m.step(fr.pads);
  }
  /** 届いた内容は信用せず、できることだけを通す */
  private apply(by: TeamId, c: Cmd) {
    if (c.k === 'busy') { const v = c.v === true && !this.waiting && !this.over; if (this.busy[by] !== v) { if (!this.paused) this.wait = 0; this.busy[by] = v; } }
    else if (c.k === 'ready' && this.waiting) this.ready[by] = true;
    else if (c.k === 'sub' && !this.over && Number.isInteger(c.o) && Number.isInteger(c.i)) this.match.orderSub(by, c.o as number, c.i as number);
    else if (c.k === 'man' && !this.over) this.match.setManual(by, c.v === true);
  }
  hash(): number {
    const m = this.match, b = m.ball, v = [m.rng.s, m.clock, m.shot, m.pt, m.q, m.poss, b.x, b.y, b.z, b.owner, ...m.score, ...m.fouls, ...m.ctrl, this.wait, +m.manual[0], +m.manual[1], ...m.plan.map((l) => l.reduce((s, [a, c]) => s * 97 + a * 31 + c + 1, 0) % 1e9)], f = new Float64Array(v.length + m.p.length * 5);
    f.set(v);
    m.p.forEach((p, i) => f.set([p.x, p.z, p.face, p.stamina, p.who], v.length + i * 5));
    let h = 2166136261;
    for (let i = 0; i < f.length; i++) if (f[i] === 0) f[i] = 0; // -0 と 0 を同じに扱う
    for (const x of new Uint32Array(f.buffer)) h = Math.imul(h ^ x, 16777619);
    return h >>> 0;
  }
  // ───────── ずれたときのそろえ直し ─────────
  private sync(f: number) {
    this.resyncs++;
    if (this.ls.me === 0) { const s = JSON.stringify({ m: freeze(this.match), w: this.wait, busy: this.busy, ready: this.ready }); this.sendSnap(f, s); this.load(f, s); return; }
    this.holding = true;
    if (this.snap?.f === f) this.load(f, this.snap.s);
  }
  gotSnap(f: number, s: string) { this.snap = { f, s }; if (this.holding && f === this.ls.frame - 1) this.load(f, s); }
  private load(f: number, s: string) {
    const d = JSON.parse(s) as { m: string; w: number; busy: [boolean, boolean]; ready: [boolean, boolean] };
    const o = this.match.o, m = thaw(d.m); m.o = o; for (const p of m.p) p.info = o.teams[p.team].players[p.who]; // 名簿は届いたものでなく、手元のデータを使う
    this.match = m; this.wait = d.w; this.busy = d.busy; this.ready = d.ready;
    this.holding = this.syncing = false; this.snap = null; this.ls.resynced(f + 1); this.onSwap();
  }
}
