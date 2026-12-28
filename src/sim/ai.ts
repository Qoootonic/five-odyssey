import type { Match } from './match.ts';
import { DT, opp } from './match.ts';
import { atan2, cos, sin } from './dmath.ts';
import type { Pad, Player, TeamId } from './types.ts';
import { clamp, hyp } from './util.ts';

const go = (p: Player, x: number, z: number, dash = false) => { p.tx = x; p.tz = z; p.dash = dash; };

/** 操作していない選手の行き先と判断を決める */
export function think(m: Match, pads: [Pad | null, Pad | null]) {
  if (m.phase === 'ft' || m.phase === 'tip') return;
  const b = m.ball, o = m.owner();
  for (const t of [0, 1] as TeamId[]) m.help[t] = Math.max(0, m.help[t] - DT);
  if (m.phase === 'dead') { // 止まっている間に、次の持ち場へ歩く
    const r = m.restart; if (!r || r.type !== 'inbound') return;
    for (const p of m.p) { const [x, z] = p.team === r.team ? spot(m, p, r.x) : guardSpot(m, p); go(p, x, z); }
    return;
  }
  m.settle(); if (m.phase !== 'live' && m.phase !== 'inbound') return;
  if (m.phase === 'live' && (b.st === 'loose' || (b.st === 'shot' && !b.shot!.ft))) { chase(m); return; }
  if (b.st === 'net' && m.phase === 'live') { for (const p of m.p) { const own = -m.dir[p.team]; go(p, own * (3 + (p.id % 5) * 1.6), ((p.id % 5) - 2) * 2.4, true); } return; }
  const t = m.poss;
  for (const p of m.p) if (p.team === t) attack(m, p, o, pads[t]); else defend(m, p, o);
}
/** 攻めるときの持ち場 */
function spot(m: Match, p: Player, _x = 0): [number, number] {
  const d = m.dir[p.team], R = m.R, i = p.id % 5, rx = m.rimX(p.team), a = R.arc + 0.35;
  const swap = Math.floor(m.clock / 7 + i) % 2 ? 1 : -1;
  switch (i) {
    case 0: return [rx - d * (a + 0.7), 0.4 * swap];
    case 1: return [rx - d * a * 0.72, a * 0.72];
    case 2: return [rx - d * a * 0.72, -a * 0.72];
    case 3: return [rx - d * 0.6 + d * 0.3, -(R.corner + 0.4)];
    default: return [rx - d * 0.5, (Math.floor(m.clock / 9) % 2 ? 1 : -1) * (R.lane + 0.55)];
  }
}
function attack(m: Match, p: Player, o: Player | null, pad: Pad | null) {
  const t = p.team, d = m.dir[t], b = m.ball, rx = m.rimX(t);
  if (m.phase === 'inbound') {
    if (p.id === m.thrower) { if (b.owner === p.id && !(m.human(t) && pad)) { p.think -= DT; if (p.think <= 0) { const q = receiver(m, p); if (q) m.pass(p, q, hyp(q.x - p.x, q.z - p.z) > 7); else p.think = 0.2; } } return; }
    const th = m.p[m.thrower], i = p.id % 5, back = th.x * d < -m.R.hl + 1;
    if (i === 0) { go(p, th.x + (back ? d * 3.2 : -d * 1.5), clamp(th.z * 0.35, -3, 3) + (th.z > 0 ? 1 : -1) * (back ? 1.6 : 0), true); return; }
    if (i === 1 || (i === 2 && m.thrower % 5 === 1)) { go(p, th.x + d * 3.5, clamp(-th.z * 0.6, -4.5, 4.5), true); return; }
    const [x, z] = spot(m, p); go(p, x, z, back); return;
  }
  if (b.st === 'pass' && b.to === p.id) { // 受け手は少し迎えに行く
    const q = m.p[b.from], l = Math.max(1, hyp(q.x - p.x, q.z - p.z)); go(p, p.x + ((q.x - p.x) / l) * 0.5, p.z + ((q.z - p.z) / l) * 0.5); return;
  }
  if (o === p) { if (!m.isUser(p)) handler(m, p); return; }
  if (!o) { const [x, z] = spot(m, p); go(p, x, z, p.x * d < 0); return; }
  // スクリーン
  if (m.screen[t] === p.id) {
    const e = m.nearest(o.x, o.z, opp(t)); p.cut += DT;
    if (!e || p.cut > 3.2 || !m.front) { m.screen[t] = -1; p.cut = 0; } else if (p.cut < 2.2) { const l = Math.max(0.4, hyp(e.x - o.x, e.z - o.z)), s = o.z > 0 ? -1 : 1; go(p, e.x + (-(e.z - o.z) / l) * 0.75 * s * d, e.z + ((e.x - o.x) / l) * 0.75 * s * d, true); return; } else { go(p, rx - d * 1.4, p.z * 0.4, true); return; }
  }
  let [x, z] = spot(m, p);
  // ボールを持つ人と場所が重なったら、空いた所へ回る
  if (hyp(o.x - x, o.z - z) < 2.6) [x, z] = p.id % 5 === 4 ? [rx - d * 0.5, -(o.z > 0 ? 1 : -1) * (m.R.lane + 0.6)] : [rx - d * (m.R.arc * 0.95), o.z > 0 ? -2.8 : 2.8];
  // ときどきゴールへ切れ込む
  if (m.front) {
    if (p.cut > 0) { p.cut -= DT; if (p.lane > 1.8) p.cut = 0; else { x = rx - d * 1.6; z = clamp(p.z, -0.8, 0.8); } } else if (m.rng.next() < DT * 0.09 && p.id % 5 !== 4) p.cut = 1.7;
  }
  if (p.lane > 2) { z = (p.z > 0 ? 1 : -1) * (m.R.lane + 1); if (p.cut) p.cut = 0; }
  go(p, x, z, p.x * d < 1 || p.cut > 0);
}
function receiver(m: Match, p: Player): Player | null {
  let best: Player | null = null, bs = 0.35;
  for (const q of m.p) if (q.team === p.team && q !== p) { const l = hyp(q.x - p.x, q.z - p.z), s = Math.min(3, open(m, q)) + (q.id % 5 === 0 ? 1.2 : 0) - l * 0.16 - danger(m, p, q); if (s > bs) { bs = s; best = q; } }
  return best ?? (m.t5 > 3 ? m.target(p, null) : null);
}
const open = (m: Match, p: Player) => { const e = m.nearest(p.x, p.z, opp(p.team)); return e ? hyp(e.x - p.x, e.z - p.z) : 6; };
/** パスの通り道に守備がいる危なさ */
function danger(m: Match, a: Player, q: Player) {
  const dx = q.x - a.x, dz = q.z - a.z, l2 = Math.max(0.1, dx * dx + dz * dz); let r = 0;
  for (const e of m.p) if (e.team !== a.team) { const u = ((e.x - a.x) * dx + (e.z - a.z) * dz) / l2; if (u < 0.1 || u > 0.93) continue; const d = hyp(a.x + dx * u - e.x, a.z + dz * u - e.z); if (d < 1) r += (1 - d) * 1.3; }
  return r;
}
const worth = (m: Match, p: Player) => { const d = m.rimD(p, p.team), kind = d < 3.4 ? 'layup' : 'jumper'; return m.chance(p, kind, Math.min(1, m.contest(p) + clamp((2.6 - open(m, p)) / 2, 0, 1) * 0.35)) * (m.isThree(p.x, p.z, p.team) ? 2.62 + 0.18 * calm(m) : 2) * load(m, p); };
/** 1人に集まりすぎたら、ほかの選手にも回す。守りが集まるのと同じ働き */
function load(m: Match, p: Player) { const l = m.box[p.team], n = l.reduce((s, b) => s + b.fga, 0); return n < 10 ? 1 : 1 - clamp((l[p.who].fga / n - 0.2) * 1.6, 0, 0.3); }
/** 1クォーターが長い試合ほど、じっくり攻める（0=3分以下 〜 1=本物と同じ長さ） */
const calm = (m: Match) => clamp((m.o.minutes - 3) / (m.o.rules === 'NBA' ? 9 : 7), 0, 1);
/** ボールを持ったAI */
function handler(m: Match, p: Player) {
  const t = p.team, d = m.dir[t], rx = m.rimX(t), b = m.ball, D = m.rimD(p, t), e = m.nearest(p.x, p.z, opp(t)), gap = e ? hyp(e.x - p.x, e.z - p.z) : 9;
  if (p.st !== 'run' && p.st !== 'move') return;
  p.think -= DT; const left = Math.min(m.shotOff() ? m.clock : m.shot, m.clock);
  if (!m.front) { go(p, rx - d * 7, clamp(p.z * 0.5, -3, 3) + (e && gap < 1.6 && (e.x - p.x) * d > 0 ? (p.z > e.z ? 1.8 : -1.8) : 0), gap < 3 || m.t8 > 3); if (gap < 1.3 && p.think <= 0) { p.think = 0.5; if (m.rng.next() < 0.35) m.trick(p, d * 0.5, p.z > (e?.z ?? 0) ? 1 : -1); } if (m.t8 < 5 && gap > 1) return; }
  if (left < 0.75 && (left < 0.5 || D < 9)) { m.shoot(p); return; }
  if (p.drive > 0) {
    p.drive -= DT; const l = Math.max(0.3, D); let x = rx, z = 0;
    if (e && gap < 1.5) { const f = ((e.x - p.x) * (rx - p.x) + (e.z - p.z) * -p.z) / l; if (f > 0.2) { const s = p.side; x = p.x + ((rx - p.x) / l) * 1.8 + (p.z / l) * 1.7 * s; z = p.z - (p.z / l) * 1.8 + ((rx - p.x) / l) * 1.7 * s; if (gap < 1.05 && p.cool <= 0 && m.rng.next() < 0.05) m.trick(p, x - p.x, z - p.z); } }
    go(p, x, z, true);
    if (D < 3 && (D < 1.7 || m.contest(p) < 0.5 || p.lane > 2)) { m.shoot(p); return; }
    if (D < 5.6 && D > 3.4 && gap > 1.35 && p.t > 0.3 && m.rng.next() < DT * 0.9) { m.shoot(p); return; }
  }
  if (b.used && !b.dribble && p.think > 0.1) p.think = 0.1;
  if (p.think > 0) return;
  p.think = 0.3 + m.rng.next() * 0.35;
  const me = worth(m, p), k = clamp((left - 2) / 17, 0, 1), early = calm(m) * clamp((left - 9) / 6, 0, 1), need = 0.68 + 0.6 * k + early * 0.38 - (left < 4 ? 0.35 : 0);
  let best: Player | null = null, bv = 0;
  for (const q of m.p) if (q.team === t && q !== p && hyp(q.x - p.x, q.z - p.z) < 13 && !(m.front && q.x * d < 0.4)) { const v = worth(m, q) * (0.94 + Math.min(0.12, open(m, q) * 0.03)) + (q.id % 5 > 2 && m.rimD(q, t) < 3.4 ? 0.16 : 0) - danger(m, p, q) * 0.7 - (hyp(q.x - p.x, q.z - p.z) > 9 ? 0.15 : 0); if (v > bv) { bv = v; best = q; } }
  if (me > need && me >= bv - 0.08 && D < m.R.arc + 1.6) { m.shoot(p); return; }
  if (best && bv > me + 0.16 && (bv > need - 0.05 || m.rng.next() < 0.1 || (b.used && !b.dribble)) && left > 1.2) { m.pass(p, best, danger(m, p, best) > 0.35 && hyp(best.x - p.x, best.z - p.z) > 5); return; }
  if (b.used && !b.dribble) { if (best && m.rng.next() < 0.6) m.pass(p, best, danger(m, p, best) > 0.3); else if (m.t5 > 2 || left < 3) m.shoot(p); return; }
  if (p.drive <= 0) {
    const will = 0.3 + (m.rt(p, 'hnd') + m.rt(p, 'ins') - 120) * 0.004 + (gap > 1.8 ? 0.12 : 0) + (left < 9 ? 0.2 : 0);
    if (m.rng.next() < will * (1 - early * 0.85) && D < 11) { p.drive = 1.6; p.side = m.rng.next() < 0.5 ? 1 : -1; return; }
    if (m.rng.next() < 0.08 && m.screen[t] < 0 && p.id % 5 !== 4) { const q = m.team(t)[4]; if (q) { m.screen[t] = q.id; q.cut = 0; } }
    const [x, z] = p.id % 5 >= 3 ? [p.x + (rx - p.x) * 0.12, p.z + (p.z > 0 ? 0.5 : -0.5)] : spot(m, p); go(p, x + (m.rng.next() - 0.5) * 1.5, z + (m.rng.next() - 0.5) * 3);
    if (best && m.rng.next() < 0.1) m.pass(p, best, false);
  }
}
/** 相手とゴールの間に立つ */
function guardSpot(m: Match, p: Player): [number, number] {
  const q = m.man(p); if (!q) return [p.x, p.z];
  const rx = m.rimX(q.team), l = Math.max(0.3, m.rimD(q, q.team)), o = m.owner(), on = o === q;
  let g = on ? (l > m.R.arc + 1.5 ? 1.8 : l < 3 ? 0.7 : 1.25) : clamp(l * 0.3, 0.8, 2.9);
  if (on) g += { easy: 0.45, normal: 0.1, hard: -0.08 }[m.human(q.team) ? m.o.skill : 'normal'];
  let x = q.x + ((rx - q.x) / l) * g, z = q.z - (q.z / l) * g;
  if (!on && o) { x += (o.x - x) * 0.1; z += (o.z - z) * 0.14; }
  return [x, z];
}
function defend(m: Match, p: Player, o: Player | null) {
  if (p.st !== 'run') return;
  const t = p.team, q = m.man(p), a = opp(t), rx = m.rimX(a), lv = m.human(a) ? { easy: 0.55, normal: 1, hard: 1.3 }[m.o.skill] : 1;
  let [x, z] = guardSpot(m, p); const far = hyp(x - p.x, z - p.z);
  let dash = far > 1.8 || (p.x - rx) * m.dir[a] < -9;
  if (o && m.phase === 'live') {
    const d = hyp(o.x - p.x, o.z - p.z), D = m.rimD(o, a), mine = q === o, om = m.man(o), beat = om ? hyp(om.x - o.x, om.z - o.z) > 1.5 || m.rimD(om, a) > D + 0.2 : true;
    // 抜かれた味方の手助け
    if (!mine && ((beat && D < 6.5 && m.rimD(p, a) < D + 0.4 && [...m.team(t)].filter((r) => r !== om).sort((u, v) => hyp(u.x - o.x, u.z - o.z) - hyp(v.x - o.x, v.z - o.z))[0] === p) || (m.help[t] > 0 && p.id % 5 === 4))) { const l = Math.max(0.4, D), g = Math.min(0.9, l * 0.5); x = o.x + ((rx - o.x) / l) * g; z = o.z - (o.z / l) * g; dash = true; }
    if (!m.isUser(p)) {
      // シュートへの反応
      if (['jumper', 'layup', 'dunk'].includes(o.st) && !o.aim && d < 2.2) { p.react += DT; if (p.react > (o.st === 'jumper' ? 0.2 : 0.16) / lv && p.cool <= 0) { p.react = 0; if (m.rng.next() < 0.5 + 0.2 * lv) m.jump(p); else p.cool = 0.6; } const c = d > 1.15 ? 0.35 : 0; x = p.x + (o.x - p.x) * c; z = p.z + (o.z - p.z) * c; }
      else { if (o.st === 'fake' && d < 1.7 && p.react === 0 && o.t < 0.05 && m.rng.next() < 0.38) m.jump(p); p.react = 0; }
      if (mine && d < 1.15 && p.cool <= 0 && m.rng.next() < DT * 0.13 * lv && !['jumper', 'layup', 'dunk'].includes(o.st)) m.swipe(p);
    }
  }
  if (p.lane > 2.1 && m.R.def3) { z = (p.z > 0 ? 1 : -1) * (m.R.lane + 0.8); dash = true; }
  go(p, x, z, dash);
}
/** こぼれ球とリバウンド */
function chase(m: Match) {
  const b = m.ball; let x = b.x, z = b.z, T = 0;
  if (b.st === 'shot') { const s = b.shot!; if (b.dur - b.t > 0.9) { for (const p of m.p) { if (p.team === s.team) { const [a, c] = spot(m, p); go(p, a, c); } else { const [a, c] = guardSpot(m, p), k = p.id % 5 < 3 ? 0.35 : 0; go(p, a + (m.rimX(s.team) - a) * k, c * (1 - k)); } } } x = s.tx - m.dir[s.team] * 1.5; z = s.tz * 3; T = b.dur - b.t + 0.6; }
  else { let y = b.y, vy = b.vy; const h = 2.3; for (T = 0; T < 1.6 && !(vy < 0 && y < h); T += 0.04) { vy -= 9.8 * 0.04; y += vy * 0.04; } x = b.x + b.vx * Math.min(T, 1.2); z = b.z + b.vz * Math.min(T, 1.2); if (b.y < 1.4) { x = b.x + b.vx * 0.25; z = b.z + b.vz * 0.25; } }
  for (const t of [0, 1] as TeamId[]) {
    const far = (p: Player) => hyp(p.x - x, p.z - z) - m.rt(p, 'reb') * 0.006 - (b.reb >= 0 ? (m.luck[p.id] ?? 0) * 1.6 : 0), l = m.team(t).sort((p, q) => far(p) - far(q)), def = b.shot ? b.shot.team !== t : b.reb >= 0 ? b.reb !== t : m.poss !== t || !m.ctl;
    l.forEach((p, i) => {
      const crash = (def ? i < 4 : i < 1 && (b.reb < 0 || (m.luck[p.id] ?? 1) > 0.9)) || b.y < 1.2 && i < 2;
      if (crash) {
        const a = atan2(p.z - z, p.x - x), r = i ? 0.55 : 0; go(p, x + cos(a) * r, z + sin(a) * r, true);
        if (b.st === 'loose' && b.reb >= 0 && !m.isUser(p) && p.st === 'run' && i < (def ? 2 : 1) && (m.luck[p.id] ?? 1) > 1.3 && b.vy < 0 && b.y > 2.3 && b.y < 3.5 && hyp(b.x - p.x, b.z - p.z) < 1.1) m.jump(p);
      } else if (def) { const [a, c] = guardSpot(m, p); go(p, a, c); } else go(p, m.rimX(t) - m.dir[t] * (8 + i), (i - 3) * 3);
    });
    if (m.human(t) && b.st === 'loose' && m.phase === 'live') { const c = m.p[m.ctrl[t]]; if (l[0] !== c && (!c || hyp(c.x - x, c.z - z) > hyp(l[0].x - x, l[0].z - z) + 1.6)) m.ctrl[t] = l[0].id; }
  }
}
