import { freeze, thaw, type Match } from '../sim/match.ts';
import type { BallSt, Phase, Player } from '../sim/types.ts';
/** リプレイ用の録画。描画に使う値だけを1秒30コマで残す */
const P = 12, HEAD = 15, HZ = 30, KEEP = HZ * 8;
const ST: Player['st'][] = ['run', 'jumper', 'layup', 'dunk', 'block', 'pass', 'steal', 'move', 'fake', 'stagger', 'fall', 'ftshot', 'hang', 'cheer'], BS: BallSt[] = ['held', 'pass', 'shot', 'loose', 'net', 'dead'], PH: Phase[] = ['tip', 'live', 'dead', 'inbound', 'ft', 'break', 'over'];
export interface Clip { m: Match; f: Float32Array[]; at: number; title: string; note: string; kind: 'dunk' | 'buzzer' | 'shot' | 'block' }
export class Recorder {
  private buf: Float32Array[] = []; private n = 0; clips: Clip[] = [];
  reset() { this.buf = []; this.clips = []; this.n = 0; }
  push(m: Match) {
    if (this.n++ % 2) return; const size = HEAD + m.p.length * P, a = this.buf.length >= KEEP ? this.buf.shift()! : new Float32Array(size), b = m.ball;
    a.set([b.x, b.y, b.z, b.owner, BS.indexOf(b.st), +b.dribble, PH.indexOf(m.phase), +m.ctl, m.poss, m.carry, b.to, b.from, b.t, b.dur, m.pt]);
    m.p.forEach((p, i) => a.set([p.x, p.y, p.z, p.face, p.vx, p.vz, Math.max(0, ST.indexOf(p.st)), p.t, p.dur, p.side, p.aim, p.vy], HEAD + i * P)); this.buf.push(a);
  }
  cut(m: Match, ago: number, kind: Clip['kind'], title: string, note: string): Clip {
    const at = Math.max(0, this.buf.length - 1 - Math.round(ago * HZ)); let from = Math.max(0, at - 5 * HZ);
    for (let i = at; i > from; i--) if (Math.hypot(this.buf[i][0] - this.buf[i - 1][0], this.buf[i][2] - this.buf[i - 1][2]) > 2.5) from = i;
    const c: Clip = { m: thaw(freeze(m)), f: this.buf.slice(from).map((x) => x.slice()), at: at - from, kind, title, note }; this.clips.push(c); if (this.clips.length > 8) this.clips.splice(this.clips.findIndex((q) => q.kind === 'dunk'), 1); return c;
  }
}
/** 切り出した場面を再生する。瞬間の前後はゆっくり */
export class ReplayPlayer {
  clip: Clip; cam: number; k = 0; hit = false; private i: number; private end: number;
  constructor(clip: Clip, cam: number, before = 1.7) { this.clip = clip; this.cam = cam; this.i = Math.max(0, clip.at - before * HZ); this.end = Math.min(clip.f.length - 1.01, clip.at + 0.75 * HZ); this.apply(); }
  get done() { return this.i >= this.end; }
  step(dt: number) { const left = (this.clip.at - this.i) / HZ, s = left < 0.75 && left > -0.35 ? (this.clip.kind === 'shot' ? 0.5 : 0.3) : 0.75, d = dt * s; this.i = Math.min(this.end, this.i + d * HZ); this.hit = left > 0 && this.i >= this.clip.at; this.apply(); return d; }
  private apply() {
    const { f, m } = this.clip, n = Math.max(0, Math.floor(this.i)), a = f[n], b = f[Math.min(f.length - 1, n + 1)], q = m.ball; this.k = this.i - n;
    [q.ox, q.oy, q.oz] = [a[0], a[1], a[2]]; [q.x, q.y, q.z] = [b[0], b[1], b[2]]; q.owner = b[3]; q.st = BS[b[4]]; q.dribble = !!b[5]; m.phase = PH[b[6]]; m.ctl = !!b[7]; m.poss = b[8] as 0 | 1; m.carry = b[9]; q.to = b[10]; q.from = b[11]; q.t = b[12]; q.dur = b[13]; m.pt = b[14];
    m.p.forEach((p, j) => { const o = HEAD + j * P; p.ox = a[o]; p.oy = a[o + 1]; p.oz = a[o + 2]; p.x = b[o]; p.y = b[o + 1]; p.z = b[o + 2]; p.face = b[o + 3]; p.vx = b[o + 4]; p.vz = b[o + 5]; p.st = ST[b[o + 6]]; p.t = b[o + 7]; p.dur = b[o + 8]; p.side = b[o + 9]; p.aim = b[o + 10]; p.vy = b[o + 11]; });
  }
}
