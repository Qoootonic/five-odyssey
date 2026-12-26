import { clockText, qName } from '../sim/clock.ts';
import { DT, type Match } from '../sim/match.ts';
import type { Ev, TeamId } from '../sim/types.ts';
import { Recorder, type Clip } from './replay.ts';
/** 見せる場面の数 */
export const REEL = 5;
type Hit = { v: number; t: number; kind: Clip['kind']; title: string; note: string };
/** 自動で決める試合を、画面に出さずに最後まで進め、名場面を集める */
export class Digest {
  m: Match; private rec = new Recorder(); private best: { v: number; n: number; c: Clip }[] = []; private pend: Hit | null = null; private n = 0;
  constructor(m: Match) { this.m = m; m.o.humans = [false, false]; }
  get clips() { return [...this.best].sort((a, b) => a.n - b.n).map((x) => x.c); }
  /** ms ミリ秒だけ進める。終われば true */
  run(ms: number) {
    const m = this.m, end = performance.now() + ms; while (m.phase !== 'over' || this.pend) {
      for (let i = 0; i < 200 && (m.phase !== 'over' || this.pend); i++) this.step(); if (performance.now() >= end) break;
    }
    return m.phase === 'over' && !this.pend;
  }
  private step() {
    const m = this.m; if (m.phase === 'break' && !this.pend) { m.nextPeriod(); this.rec.reset(); } m.step([null, null]); this.rec.push(m);
    for (const e of m.ev) { const h = this.rate(e); if (h && (!this.pend || h.v > this.pend.v)) this.pend = h; } m.ev = [];
    const p = this.pend; if (!p || (p.t += DT) < 1.05) return; this.pend = null;
    // 同じ種類の場面は、2つ目から少しずつ値打ちを下げて、いろいろな場面が残るようにする
    const l = [...this.best.map((x) => ({ v: x.v, k: x.c.title, x })), { v: p.v, k: p.title, x: null }], worth = (q: (typeof l)[number]) => q.v - 1.5 * l.filter((o) => o !== q && o.k === q.k && (o.v > q.v || (o.v === q.v && l.indexOf(o) < l.indexOf(q)))).length;
    if (l.length > REEL) { const low = l.reduce((a, b) => (worth(b) < worth(a) ? b : a)); if (!low.x) return; this.best.splice(this.best.indexOf(low.x), 1); }
    this.best.push({ v: p.v, n: this.n++, c: this.rec.cut(m, p.t, p.kind, p.title, p.note) }); this.rec.clips = [];
  }
  /** 場面の見ごたえ。見せるほどでなければ null */
  private rate(e: Ev): Hit | null {
    const m = this.m, [a, b] = m.score, late = m.q >= 4 && m.clock < 60, note = (who: string, t: TeamId) => `${qName(m.q)} ${clockText(m.clock)}　${who}（${m.o.teams[t].short}）　${m.o.teams[0].short} ${a} - ${b} ${m.o.teams[1].short}`;
    if (e.type === 'call') return e.title === 'ブロック！' && e.team !== -1 ? { v: 3 + (e.team === 0 ? 1 : 0) + (late && Math.abs(a - b) <= 4 ? 3 : 0), t: 0, kind: 'block', title: 'ブロック', note: note(e.note, e.team) } : null;
    if (e.type !== 'score' || e.ft) return null; const now = e.team ? b - a : a - b, was = now - e.pts, turn = was <= 0 && now > 0;
    const key = late && now >= -1 && was <= 3, v = (e.team === 0 ? 1 : 0) + (e.buzzer ? 9 : 0) + (e.kind === 'dunk' ? 4 : e.pts === 3 ? 2 + (e.dist > 8.2 ? 1.5 : 0) : 0) + (key ? 4 : 0) + (turn ? (m.q >= 4 ? 2.5 : 0.7) : 0); if (v < 2) return null;
    return { v, t: 0, kind: e.buzzer ? 'buzzer' : e.kind === 'dunk' ? 'dunk' : 'shot', title: e.buzzer ? 'ブザービーター' : key && turn ? '終盤の逆転シュート' : e.kind === 'dunk' ? 'ダンク' : e.pts === 3 ? '3ポイント' : turn ? '逆転シュート' : key ? '勝負どころの得点' : 'シュート', note: note(m.p[e.id].info.name, e.team) };
  }
}
