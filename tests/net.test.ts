import { describe, expect, it } from 'vitest';
import { findTeam, TEAMS } from '../src/data/teams.ts';
import { NetGame } from '../src/net/game.ts';
import { Lockstep, pack, unpack } from '../src/net/lockstep.ts';
import { cleanOpts, netKits, ruleOf } from '../src/net/opts.ts';
import { DT } from '../src/sim/match.ts';
import { emptyPad, type Pad } from '../src/sim/pad.ts';
import type { TeamData } from '../src/sim/types.ts';
import { Rng } from '../src/sim/util.ts';

describe('端末によらない計算', () => {
  it('試合の計算に、端末で答えが変わる関数を使っていない', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    for (const f of [...readdirSync('src/sim').map((n) => `src/sim/${n}`), 'src/net/game.ts', 'src/net/lockstep.ts']) {
      const s = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(s.match(/Math\.(sin|cos|tan|a?tan2?|asin|acos|exp|log\w*|pow|hypot|cbrt|random)\b|\*\*/g), f).toBeNull();
    }
  });
});

/** 決まった乱数で動き回り、ときどきボタンを押す人 */
function bot(seed: number) {
  const r = new Rng(seed); let p = emptyPad(), t = 0;
  return (): Pad => {
    if (t-- <= 0) { t = 4 + r.next() * 26; const a = r.next() * 6.28, b = r.next(); p = { ...emptyPad(), mx: Math.cos(a), mz: Math.sin(a), dash: r.next() < 0.5, pass: b < 0.2, shoot: b > 0.2 && b < 0.5, lob: b > 0.5 && b < 0.55, call: b > 0.55 && b < 0.6 }; if (b > 0.85) { p.move = true; p.ax = Math.sin(a); p.az = Math.cos(a); } }
    return p;
  };
}
interface Line { lat: number; jit: number; loss: number; dup?: number }
/** 2台と、遅れたり消えたりする回線を模した場 */
function pair(line: Line, minutes = 0.4, rules: 'NBA' | 'FIBA' = 'NBA') {
  const o = { teams: [TEAMS[0], TEAMS[5]] as [TeamData, TeamData], rules, minutes, humans: [true, true] as [boolean, boolean], skill: 'normal' as const, seed: 77 };
  const g = [0, 1].map((i) => new NetGame(i as 0 | 1, 1, o)), net = new Rng(9), wire: { at: number; to: number; u: Uint8Array }[] = [], bots = [bot(1), bot(2)];
  const acc = [0, 0], start = [0, 90], stall = [0, 0]; let now = 1000, cut = false;
  g[0].sendSnap = (f, s) => setSnap.push({ at: now + 200, f, s });
  const setSnap: { at: number; f: number; s: string }[] = [], hashes: Map<number, number>[] = [new Map(), new Map()];
  const tick = (ms: number) => {
    now += ms;
    for (let k = wire.length - 1; k >= 0; k--) if (wire[k].at <= now) { const w = wire.splice(k, 1)[0]; g[w.to].ls.recv(w.u, now); }
    for (let k = setSnap.length - 1; k >= 0; k--) if (setSnap[k].at <= now) { const q = setSnap.splice(k, 1)[0]; g[1].gotSnap(q.f, q.s); }
    g.forEach((q, i) => {
      if (now < 1000 + start[i]) return;
      acc[i] = Math.min(0.1, acc[i] + (ms / 1000) * q.ls.rate());
      while (acc[i] >= DT) {
        q.ls.sample(bots[i]);
        if (!q.canStep()) { stall[i]++; acc[i] = Math.min(acc[i], DT); break; }
        acc[i] -= DT; q.step(); q.match.ev = [];
        if (q.ls.frame % 20 === 0) hashes[i].set(q.ls.frame, q.hash());
      }
      q.ls.tune(16, ms / 1000);
      if (!cut && net.next() >= line.loss) wire.push({ at: now + line.lat + net.next() * line.jit, to: 1 - i, u: q.ls.packet(now) });
    });
  };
  const same = () => { let n = 0; for (const [f, h] of hashes[0]) if (hashes[1].has(f)) { expect(hashes[1].get(f), `${f}コマ目`).toBe(h); n++; } return n; };
  return { g, tick, same, stall, hashes, run: (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) tick(dt); }, cut: (v: boolean) => { cut = v; } };
}
const next = (p: ReturnType<typeof pair>) => p.g.forEach((q) => { if (q.waiting && !q.ready[q.ls.me]) q.ls.command({ k: 'ready' }); });

describe('オンライン対戦', () => {
  it('操作を小さくまとめて元に戻せる', () => {
    const p = { ...emptyPad(), mx: -0.71, mz: 1, dash: true, move: true, call: true };
    expect(unpack(pack(p))).toEqual(p); expect(unpack(pack(emptyPad()))).toEqual(emptyPad());
    for (let i = 0; i < 360; i++) { const a = (i * Math.PI) / 180, q = unpack(pack({ ...emptyPad(), ax: Math.cos(a), az: Math.sin(a) })); expect(q.ax * Math.cos(a) + q.az * Math.sin(a)).toBeGreaterThan(0.999); }
  });
  for (const rules of ['NBA', 'FIBA'] as const) it(`遅れや取りこぼしのある回線でも、2台の試合が最後まで同じ（${rules}）`, () => {
    const p = pair({ lat: 45, jit: 40, loss: 0.08 }, 0.4, rules);
    for (let i = 0; i < 900 && !(p.g[0].over && p.g[1].over); i++) { p.run(500); next(p); }
    expect(p.g.map((q) => q.over)).toEqual([true, true]); p.run(1000);
    expect(p.same()).toBeGreaterThan(300); expect(p.g.map((q) => q.resyncs)).toEqual([0, 0]);
    expect(p.g[0].match.box).toEqual(p.g[1].match.box); expect(p.g[0].match.score).toEqual(p.g[1].match.score); expect(p.g[0].match.score[0] + p.g[0].match.score[1]).toBeGreaterThan(0);
  });
  it('普通の回線では、ほとんど止まらない', () => {
    const p = pair({ lat: 30, jit: 10, loss: 0.01 }, 5);
    p.run(8000); p.stall[0] = p.stall[1] = 0; p.run(20000);
    expect(Math.max(...p.stall)).toBeLessThan(12); expect(p.g[0].ls.delay).toBeLessThanOrEqual(6);
    expect(Math.abs(p.g[0].ls.frame - p.g[1].ls.frame)).toBeLessThan(5); expect(p.g[0].ls.frame).toBeGreaterThan(27 * 60);
  });
  it('一時停止が両方の同じ時点で効き、1分で自動的に再開する', () => {
    const p = pair({ lat: 60, jit: 20, loss: 0.05 }, 5), [a, b] = p.g, at = () => [a, b].map((g) => g.match.clock + g.match.pt + g.match.ball.y);
    p.run(6000); b.ls.command({ k: 'busy', v: true }); b.ls.command({ k: 'constructor' }); p.run(600);
    expect([a.paused, b.paused]).toEqual([true, true]); const t = at(); expect(t[0]).toBe(t[1]); p.run(1000); expect(at()).toEqual(t);
    a.ls.command({ k: 'busy', v: false }); p.run(500); expect(a.paused).toBe(true); // 止めた側だけが再開できる
    b.ls.command({ k: 'busy', v: false }); p.run(1000); expect([a.paused, b.paused]).toEqual([false, false]);
    a.ls.command({ k: 'busy', v: true }); p.run(1000); expect(b.paused).toBe(true); p.run(61000); expect([a.paused, b.paused]).toEqual([false, false]); p.same();
  });
  it('クォーターの合間は、両方が押すか1分たつまで待つ', () => {
    const p = pair({ lat: 30, jit: 10, loss: 0 }, 0.2), [a, b] = p.g, till = (f: () => boolean) => { for (let i = 0; i < 400 && !f(); i++) p.run(200); expect(f()).toBe(true); };
    till(() => a.waiting && b.waiting); a.ls.command({ k: 'ready' }); p.run(3000); expect([a.match.q, b.match.q]).toEqual([1, 1]); expect(b.ready).toEqual([true, false]);
    b.ls.command({ k: 'ready' }); p.run(600); expect([a.match.q, b.match.q]).toEqual([2, 2]);
    till(() => a.waiting && b.waiting); p.run(62000); expect([a.match.q, b.match.q]).toEqual([3, 3]); p.same();
  });
  it('数秒とぎれても、つながれば続きから同じ試合になる', () => {
    const p = pair({ lat: 40, jit: 10, loss: 0 }, 5);
    p.run(8000); const f = p.g[0].ls.frame; p.cut(true); p.run(5000);
    expect(p.g[0].ls.frame).toBeLessThan(f + 40);
    p.cut(false); p.run(5000);
    expect(p.g[0].ls.frame).toBeGreaterThan(f + 200); p.same(); expect(p.g[0].resyncs).toBe(0);
  });
  it('万一ずれても、気づいて元にそろえる', () => {
    const p = pair({ lat: 40, jit: 20, loss: 0.03 }, 5);
    p.run(8000); p.g[1].match.p[7].x += 3; p.run(4000);
    expect(p.g[0].resyncs).toBe(1); expect(p.g[1].resyncs).toBe(1);
    p.hashes.forEach((h) => h.clear()); p.run(4000); expect(p.same()).toBeGreaterThan(5);
    expect(p.g[0].resyncs).toBe(1);
  });
  it('前の試合の通信や壊れた通信は受け取らない', () => {
    const a = new Lockstep(0, 1), old = new Lockstep(1, 2), b = new Lockstep(1, 1);
    old.sample(emptyPad); a.recv(old.packet(5), 5); expect(a.heard).toBe(0);
    b.sample(emptyPad); const u = b.packet(9); a.recv(u.subarray(0, 20), 9); expect(a.heard).toBe(0);
    a.recv(u, 9); expect(a.heard).toBe(9);
  });
});

describe('部屋の条件', () => {
  it('おかしな値は受け取らず、使える値にする', () => {
    expect(cleanOpts({ min: 9999, rule: '<b>', court: 7 })).toEqual({ min: 3, rule: 'NBA', court: 0 }); expect(cleanOpts(null).min).toBe(3); expect(cleanOpts({ min: 5, rule: 'FIBA', court: 1 })).toEqual({ min: 5, rule: 'FIBA', court: 1 });
    expect(findTeam('constructor')).toBeNull(); expect(findTeam({})).toBeNull();
  });
  it('同じリーグならルールは決まり、混ざったときだけ選べる。同じチーム同士でもユニフォームは分かれる', () => {
    const n = TEAMS.find((t) => t.league === 'NBA')!, b = TEAMS.find((t) => t.league !== 'NBA')!, o = cleanOpts({ rule: 'FIBA' });
    expect([ruleOf(n, n, o), ruleOf(b, b, cleanOpts(null)), ruleOf(n, b, o)]).toEqual(['NBA', 'FIBA', 'FIBA']);
    for (const t of TEAMS) for (const c of [0, 1] as const) { const [i, j] = netKits(t, t, c); expect(i, t.id).not.toBe(j); }
  });
});
