import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import { BALL_R } from '../sim/rules.ts';
import type { Player } from '../sim/types.ts';
import { angDiff, clamp, hyp } from '../sim/util.ts';
import { kitsOf, type Kit } from '../ui/kit.ts';
import { BN, dress, lookOf, makeRig, REF_LOOK, setLod, wear, type Rig } from './body.ts';

const N = 12; // 選手10 + 審判2
interface Pose { hip: number; pitch: number; roll: number; twist: number; leg: [number, number]; knee: [number, number]; spread: number; arm: [number, number]; abd: [number, number]; elbow: [number, number]; head: number }
interface Vis { face: number; ph: number; w: number; x: number; z: number; seen: boolean; low: number;
  /** 腕をボールへ伸ばしている割合と、体から見た手の場所 */ k: [number, number]; at: [THREE.Vector3, THREE.Vector3];
  /** 動きの切り替わりをなめらかにする */ key: string; cur: Pose | null; from: Pose | null; mix: number; near: boolean; stoop: number }
const PAIRS = ['leg', 'knee', 'arm', 'abd', 'elbow'] as const, ONES = ['hip', 'pitch', 'roll', 'twist', 'spread', 'head'] as const;
/** 2つの姿勢の間。k が1なら a */
const between = (a: Pose, b: Pose, k: number): Pose => { const o = { ...a }; for (const n of ONES) o[n] = b[n] + (a[n] - b[n]) * k; for (const n of PAIRS) o[n] = [b[n][0] + (a[n][0] - b[n][0]) * k, b[n][1] + (a[n][1] - b[n][1]) * k]; return o; };
/** 片手か両手か。null はボールに触らない */
type Grab = { both: boolean; hold: boolean } | null;
const REF_KIT: Kit = { shirt: '#c9ced6', shorts: '#14161c', trim: '#14161c', pat: '#a9b0bc', num: '#14161c', edge: '#ffffff', pattern: 0 };
export class PlayersView {
  group = new THREE.Group();
  private rigs: Rig[] = [];
  blobs: THREE.InstancedMesh; private alpha = 1;
  private atlas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private vis: Vis[] = [];
  private key = '';
  pos: THREE.Vector3[] = [];
  constructor() {
    this.atlas.width = 2048; this.atlas.height = 1024; this.tex = new THREE.CanvasTexture(this.atlas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.tex.premultiplyAlpha = true;
    for (let i = 0; i < N; i++) { const r = makeRig(this.tex); this.rigs.push(r); this.group.add(r.mesh); }
    this.blobs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#160b02', transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), N);
    this.blobs.frustumCulled = false; this.group.add(this.blobs);
    for (let i = 0; i < N; i++) { this.vis.push({ face: 0, ph: i * 1.3, w: 0, x: 0, z: 0, seen: false, low: 0, k: [0, 0], at: [new THREE.Vector3(), new THREE.Vector3()], key: '', cur: null, from: null, mix: 1, near: false, stoop: 0 }); this.pos.push(new THREE.Vector3()); }
  }
  lod(l: 0 | 1) { for (const r of this.rigs) setLod(r, l); }
  /** 選手が替わったら、体と番号を作り直す */
  private paint(m: Match) {
    const kits = kitsOf(m.o), key = JSON.stringify(kits) + m.p.map((p) => p.team + p.info.name).join(); if (key === this.key) return; this.key = key;
    const g = this.atlas.getContext('2d')!, C = 256; let drew = false;
    for (let i = 0; i < N; i++) {
      const p = m.p[i], r = this.rigs[i], k = p ? kits[p.team] : REF_KIT, id = p ? p.info.name + p.info.no + JSON.stringify(k) + m.o.teams[p.team].id : `ref${i}`; if (id === r.key) continue; r.key = id; drew = true;
      const col = (i % 4) * 2, row = Math.floor(i / 4); dress(r, p ? lookOf(p.info) : REF_LOOK(i), k, [col, 3 - row], !p); if (!p) continue;
      g.clearRect(col * C, row * C, C * 2, C); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.fillStyle = k.num; g.strokeStyle = k.edge;
      const put = (t: string, x: number, y: number, f: string, lw: number, max: number) => { g.font = f; g.lineWidth = lw; if (lw) g.strokeText(t, x, y, max); g.fillText(t, x, y, max); }, x = col * C + C / 2, y = row * C;
      put(m.o.teams[p.team].code, x, y + 62, 'italic 900 52px "Arial Black",Impact,sans-serif', 5, 190); put(p.info.no, x, y + 156, '900 116px "Arial Black",Impact,sans-serif', 9, 190);
      const nm = p.info.name.split(/[・ 　]/), last = /[一-龥]/.test(p.info.name) ? nm[0] : nm[nm.length - 1]; put(last, x + C, y + 40, '900 38px "Hiragino Sans","Noto Sans JP",sans-serif', 0, 210); put(p.info.no, x + C, y + 150, '900 150px "Arial Black",Impact,sans-serif', 10, 210);
    }
    if (drew) this.tex.needsUpdate = true;
  }
  /** ドリブルのボールの高さ。床で0、手元で1 */
  private bounce(m: Match, p: Player) { const y = (m.ball.oy + (m.ball.y - m.ball.oy) * this.alpha - BALL_R) / (0.84 * m.reach(p) / 2.6); return clamp(y / (p.st === 'move' ? 0.595 : 1), 0, 1); }
  /** この選手（p が null なら審判）が、いまボールに手を伸ばすか */
  private grab(m: Match, p: Player | null, i: number, ball: THREE.Vector3, x: number, y: number, z: number, face: number): Grab {
    const b = m.ball, d = hyp(ball.x - x, ball.z - z), ahead = (ball.x - x) * Math.cos(face) + (ball.z - z) * Math.sin(face);
    if (!p) return i === 10 && m.phase === 'tip' && m.pt < 1.55 ? { both: true, hold: m.pt < 1.4 } : null; // ジャンプボールを上げる審判
    if (p.st === 'fall' || p.st === 'stagger') return null;
    if ((b.st === 'held' && b.owner === p.id) || (b.st === 'dead' && m.carry === p.id)) return { both: true, hold: true };
    const high = this.reachY(p) + y;
    if (b.st === 'pass') {
      if (b.from === p.id && b.t < 0.09) return { both: true, hold: false }; // 押し出して、指が離れるまで
      if (b.to === p.id && b.dur - b.t < 0.3 && ahead > -0.3) return { both: true, hold: false }; // 迎えに行く
      return null;
    }
    if (b.st === 'shot' && b.shot?.by === p.id && b.t < 0.06) return { both: false, hold: false };
    if (p.st === 'block') return d < 0.75 && ball.y < high + 0.35 && ball.y > high - 1.1 && (b.st === 'shot' || b.st === 'loose') ? { both: false, hold: false } : null;
    if (p.st === 'steal') return b.st === 'held' && b.owner >= 0 && m.p[b.owner]?.team !== p.team && d < 1.15 && ahead > 0 && p.t < 0.22 ? { both: false, hold: false } : null;
    if ((b.st === 'loose' || b.st === 'net') && p.st === 'run' && d < 1.05 && ahead > 0 && ball.y < high && (m.phase === 'live' ? b.st === 'loose' : m.fetch === p.id)) return { both: true, hold: false };
    return null;
  }
  private reachY(p: Player) { return p.info.cm * 0.0133; }
  private pose(m: Match, p: Player | null, v: Vis, sp: number, time: number, i: number, dt: number): Pose {
    const run = clamp(sp / 7, 0, 1.05), s = Math.sin(v.ph), idle = Math.sin(time * 2.2 + i) * 0.02, amp = run * 0.92, own = p && m.ball.owner === p.id;
    // 近くで守るとき、ドリブルするときは腰を落とす
    const near = v.near = !!p && !own && m.phase === 'live' && m.ctl && p.team !== m.poss && hyp(m.ball.x - p.x, m.ball.z - p.z) < 6; const want = near ? 1 : own && m.ball.dribble ? 0.85 : p ? 0.12 : 0; v.low += (want - v.low) * Math.min(1, dt * 7);
    // ドリブル：ボールが低いほど1に近い。押し出すときに沈み、受けるときに伸びる
    const drib = own && m.ball.dribble && m.ball.st === 'held', c = drib ? this.bounce(m, p) : 1, dip = 1 - c * c;
    const l = v.low * (1 - run * 0.45) + dip * 0.26 * (1 - run * 0.35);
    const o: Pose = {
      hip: 0.94 - l * 0.15 + Math.abs(Math.cos(v.ph)) * 0.045 * run + idle * 0.3, pitch: 0.03 + run * 0.2 + l * 0.27, roll: 0, twist: s * 0.2 * run, spread: 0.04 + l * 0.2,
      leg: [s * amp + run * 0.12 + l * 0.55, -s * amp + run * 0.12 + l * 0.55], knee: [0.08 + l * 0.8 + run * (0.3 + 0.95 * Math.max(0, Math.cos(v.ph))), 0.08 + l * 0.8 + run * (0.3 + 0.95 * Math.max(0, -Math.cos(v.ph)))],
      arm: [-s * amp * 0.9, s * amp * 0.9], abd: [0.14 + run * 0.08, 0.14 + run * 0.08], elbow: [0.3 + run * 1.1, 0.3 + run * 1.1], head: 0,
    };
    if (drib) { o.roll = -p.side * (0.05 + dip * 0.07); o.twist -= p.side * dip * 0.1; o.pitch += dip * 0.06; }
    if (near) { const k = 1 - run * 0.4; o.arm = [0.5 + idle * 4, 0.75]; o.abd = [0.95 * k + 0.2, 0.8 * k + 0.2]; o.elbow = [0.6, 0.75]; }
    if (v.stoop > 0.01) { const k = v.stoop; o.pitch += k * 1.15; o.hip -= k * 0.2; o.leg = [o.leg[0] + k * 0.75, o.leg[1] + k * 0.75]; o.knee = [o.knee[0] + k * 1.0, o.knee[1] + k * 1.0]; o.head -= k * 0.4; } // 低いボールは、しゃがんで拾う
    if (!p) return o;
    const u = p.dur > 0 ? clamp(p.t / p.dur, 0, 1) : 0, air = p.y > 0.03;
    switch (p.st) {
      case 'jumper': case 'ftshot': { // しゃがむ → 伸び上がる → 腕を残す
        const load = p.t < 0.18 ? p.t / 0.18 : Math.max(0, 1 - (p.t - 0.18) / 0.14); o.hip = 0.96 - load * 0.17; o.pitch = 0.05 + load * 0.12; o.leg = [load * 0.6 + (air ? 0.1 : 0), load * 0.6 - (air ? 0.12 : 0)]; o.knee = [load * 1.15 + (air ? 0.25 : 0.05), load * 1.15 + (air ? 0.4 : 0.05)]; o.spread = 0.07; o.twist = 0;
        o.arm = [2.5, 2.75]; o.abd = [0.3, -0.05]; o.elbow = [0.9, 0.12]; o.head = -0.12; break;
      }
      case 'layup': { const up = clamp((u - 0.15) / 0.4, 0, 1); o.pitch = 0.1; o.leg = [0.15 + up * 1.25, -0.25 * up]; o.knee = [0.3 + up * 1.35, 0.2]; o.hip = 0.96; o.arm = [0.7, 2.9]; o.abd = [0.7, 0]; o.elbow = [0.7, 0.1]; o.head = -0.3; break; }
      case 'dunk': { const up = clamp((u - 0.15) / 0.4, 0, 1); o.pitch = 0.05 - 0.2 * Math.sin(u * 3.1); o.leg = [0.2 + up * 0.5, -0.35 * up]; o.knee = [0.3 + up * 1.1, 0.3 + up * 1.2]; o.hip = 0.96; o.spread = 0.18; o.arm = [1.2, 3]; o.abd = [0.8, 0]; o.elbow = [0.5, 0.1]; break; }
      case 'hang': o.pitch = -0.1; o.leg = [0.3 + Math.sin(p.t * 9) * 0.25, -0.1 + Math.sin(p.t * 9) * 0.25]; o.knee = [0.9, 0.6]; o.spread = 0.2; o.arm = [2.9, 3]; o.abd = [0.12, 0.12]; o.elbow = [0.25, 0.25]; o.hip = 0.96; break;
      case 'block': o.hip = 0.97 - (air ? 0 : 0.12); o.pitch = 0; o.leg = [0.1, -0.1]; o.knee = [air ? 0.35 : 0.8, air ? 0.5 : 0.8]; o.arm = [2.75, 2.95]; o.abd = [0.35, 0.12]; o.elbow = [0.25, 0.08]; o.head = -0.25; break;
      case 'steal': o.pitch = 0.42; o.arm = [0.5, 1.45]; o.abd = [0.7, -0.1]; o.elbow = [0.7, 0.05]; o.twist = 0.3; break;
      case 'pass': if (m.wind && own && m.phase === 'inbound') { const w = clamp(p.t / 0.13, 0, 1); o.pitch = -0.12 * w + 0.28 * clamp((p.t - 0.13) / 0.11, 0, 1); o.leg = [0.3, -0.25]; break; } o.arm = [1.5, 1.5]; o.abd = [0.12, 0.12]; o.elbow = [0.1, 0.1]; o.pitch = 0.16; break;
      case 'fake': o.arm = [2, 2.2]; o.abd = [0.2, 0]; o.elbow = [1.1, 0.8]; break;
      case 'move': o.roll = Math.sin(u * Math.PI) * 0.26 * p.side; o.pitch += 0.12; o.spread += 0.14; break;
      case 'stagger': o.roll = Math.sin(u * 7) * 0.25; o.pitch = -0.22 * (1 - u); o.arm = [0.8, -0.4]; o.abd = [1.1, 1.2]; break;
      case 'fall': { const e = Math.min(1, p.t / 0.22) * (p.t > p.dur - 0.3 ? Math.max(0, (p.dur - p.t) / 0.3) : 1); o.hip = 0.94 - 0.72 * e; o.pitch = -1.1 * e; o.leg = [0.9 * e, 0.6 * e]; o.knee = [0.9 * e, 0.4 * e]; o.arm = [-0.8 * e, -0.7 * e]; o.abd = [0.7, 0.7]; break; }
      default:
        if ((m.phase === 'over' || m.phase === 'break') && !own) { const w = m.score[p.team] > m.score[p.team ? 0 : 1] && m.phase === 'over'; if (w) { o.arm = [2.7 + Math.sin(time * 9 + i) * 0.25, 2.7]; o.abd = [0.4, 0.4]; o.hip += Math.abs(Math.sin(time * 7 + i)) * 0.18; } else o.head = 0.3; }
    }
    return o;
  }
  update(m: Match, alpha: number, dt: number, time: number, ball: THREE.Vector3) {
    this.paint(m); this.alpha = alpha; const b = m.ball, L = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      const p = m.p[i] ?? null, v = this.vis[i], r = this.rigs[i]; let x: number, z: number, y = 0, face: number;
      r.mesh.visible = !!p || !m.o.practice; if (!r.mesh.visible) { this.blobs.setMatrixAt(i, L.makeScale(0, 0, 0)); continue; }
      if (p) { x = p.ox + (p.x - p.ox) * alpha; z = p.oz + (p.z - p.oz) * alpha; y = p.oy + (p.y - p.oy) * alpha; face = p.face; }
      else { // 審判：表示だけ。コートの外から、ボールについていく
        const lead = i === 10, tx = lead ? clamp(ball.x * 1.1 + Math.sign(ball.x || 1) * 5, -m.R.hl - 0.9, m.R.hl + 0.9) : clamp(ball.x - Math.sign(ball.x || 1) * 6.5, -11, 11), tz = lead ? -m.R.hw * 0.72 : -m.R.hw - 0.75;
        if (!v.seen) { v.x = tx; v.z = tz; } const dx = tx - v.x, dz = tz - v.z, l = hyp(dx, dz), st = Math.min(l, Math.min(5.5, l * 1.4) * dt); if (l > 0.3) { v.x += (dx / l) * st; v.z += (dz / l) * st; }
        if (lead && m.phase === 'tip' && m.pt < 1.7) { v.x = ball.x; v.z = -0.6; v.seen = v.seen && hyp(this.pos[i].x - v.x, this.pos[i].z - v.z) < 0.5; } // 2人の間でボールを上げる
        x = v.x; z = v.z; face = l > 1.5 && m.phase !== 'tip' ? Math.atan2(dz, dx) : Math.atan2(ball.z - z, ball.x - x);
      }
      const jumped = !v.seen || hyp(x - this.pos[i].x, z - this.pos[i].z) > 2, sp = p ? hyp(p.vx, p.vz) : dt > 0 ? Math.min(6, hyp(x - this.pos[i].x, z - this.pos[i].z) / dt) : 0;
      v.face = jumped ? face : v.face + clamp(angDiff(face, v.face) * (1 - Math.exp(-20 * dt)), -13 * dt, 13 * dt); // 向きは急に変えない
      v.w += (sp - v.w) * (1 - Math.exp(-14 * dt)); v.ph += dt * (3.4 + v.w * 1.45) * (v.w > 0.3 ? 1 : 0); v.seen = true; this.pos[i].set(x, y, z);
      this.blobs.setMatrixAt(i, L.makeScale(1 - Math.min(0.5, y * 0.4), 1, 0.8 - Math.min(0.4, y * 0.3)).setPosition(x, 0.015, z));
      const g = this.grab(m, p, i, ball, x, y, z, v.face), low = g && !(b.st === 'held' && b.dribble) ? clamp((0.95 - ball.y) / 0.75, 0, 1) : 0; v.stoop = jumped ? 0 : v.stoop + (low - v.stoop) * (1 - Math.exp(-(low > v.stoop ? 16 : 9) * dt));
      // 動きが替わったら、前の姿勢から少しずつ移す
      let o = this.pose(m, p, v, v.w, time, i, dt); const key = `${p?.st}${v.near}${m.phase === 'over'}`;
      if (key !== v.key) { v.from = jumped ? null : v.cur; v.mix = 0; v.key = key; } if (jumped) v.from = null;
      if (v.from) { v.mix = Math.min(1, v.mix + dt / (p && ['block', 'dunk', 'hang'].includes(p.st) ? 0.2 : 0.15)); o = between(o, v.from, v.mix * v.mix * (3 - 2 * v.mix)); if (v.mix >= 1) v.from = null; } v.cur = o;
      this.bones(m, p, r, v, o, x, y, z, ball, g, jumped ? 1 : dt);
    }
    this.blobs.instanceMatrix.needsUpdate = true;
  }
  /** 姿勢から、骨の位置と向きを決める */
  private bones(m: Match, p: Player | null, r: Rig, v: Vis, o: Pose, x: number, y: number, z: number, ball: THREE.Vector3, g: Grab, dt: number) {
    const J = r.j, S = ((p?.info.cm ?? 184) + 2.5) / 100 / r.h, R = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), e = new THREE.Euler(), q = new THREE.Quaternion(), t = new THREE.Vector3(), L = new THREE.Matrix4();
    const W = r.bones.map((q2) => q2.matrixWorld), node = (i: number, pa: THREE.Matrix4, off: THREE.Vector3, rx: number, ry: number, rz: number) => { L.compose(off, q.setFromEuler(e.set(rx, ry, rz)), one); W[i].multiplyMatrices(pa, L); };
    const rel = (a: number, c: number) => J[c].clone().sub(J[a]), down = (a: number, c: number) => new THREE.Vector3(0, -J[a].distanceTo(J[c]), 0), fall = p?.st === 'fall', air = y > 0.05;
    R.compose(t.set(x, y, z), q.setFromEuler(e.set(0, Math.PI / 2 - v.face, 0)), one.set(S, S, S)); one.set(1, 1, 1);
    const hp = fall ? o.pitch : o.pitch * 0.5; node(0, R, new THREE.Vector3(0, J[0].y, 0), hp, 0, o.roll);
    // 脚。地面に着いている足がちょうど床に乗るように、腰の高さを合わせる
    let low = 9; const legs = () => { low = 9; for (let j = 0; j < 2; j++) { const s = j ? -1 : 1, h = BN.thigh + j * 3; node(h, W[0], rel(0, h), -o.leg[j] - (fall ? 0 : hp), 0, s * o.spread); node(h + 1, W[h], down(h, h + 1), o.knee[j], 0, 0); const sh = o.knee[j] - o.leg[j], ft = air ? 0.75 : sh > 0.3 ? (sh - 0.3) * 0.75 : sh * 0.35; node(h + 2, W[h + 1], down(h + 1, h + 2), ft - sh, 0, -s * o.spread * 0.8); const f = W[h + 2].elements; low = Math.min(low, f[13] - (J[h + 2].y * Math.cos(ft) + (ft > 0 ? 0.13 : 0.06) * Math.sin(Math.abs(ft))) * S); } };
    legs(); if (!fall && p?.st !== 'hang') { const d = y - low; R.elements[13] += d; W[0].elements[13] += d; legs(); } else if (fall) { const d = -Math.max(0, W[0].elements[13] - 0.95 * S) - (0.94 - o.hip) * 0.6 * S; R.elements[13] += d; W[0].elements[13] += d; legs(); }
    node(1, W[0], rel(0, 1), fall ? 0 : o.pitch * 0.3, o.twist * 0.4, -o.roll * 0.3); node(2, W[1], rel(1, 2), fall ? 0 : o.pitch * 0.2, o.twist * 0.6, -o.roll * 0.3);
    node(3, W[2], rel(2, 3), o.head * 0.4 - o.pitch * 0.35, -o.twist * 0.4, -o.roll * 0.2); node(4, W[3], rel(3, 4), o.head * 0.6 - o.pitch * 0.35, -o.twist * 0.4, -o.roll * 0.2);
    // 腕
    const b = m.ball, own = !!g?.hold && b.st === 'held', main = p && p.side < 0 ? 0 : 1, fkH = new THREE.Vector3(), fkE = new THREE.Vector3(), cf = Math.cos(v.face), sf = Math.sin(v.face), hd = new THREE.Vector3(), sh = new THREE.Vector3(), d = new THREE.Vector3(), el = new THREE.Vector3(), bend = new THREE.Vector3(), xa = new THREE.Vector3(), za = new THREE.Vector3(), M = new THREE.Matrix4();
    for (let j = 0; j < 2; j++) {
      const s = j ? -1 : 1, c = BN.clav + j * 4, up = c + 1; let ik = false;
      if (g && !own) { if (g.both || j === main) { ik = true; hd.copy(ball); if (g.both) { hd.x += sf * s * 0.13; hd.z -= cf * s * 0.13; } else hd.y -= 0.04; } }
      else if (own && p) {
        const both = !b.dribble && !(p.st === 'layup' && p.t / p.dur > 0.35) && p.st !== 'dunk', shot = p.st === 'jumper' || p.st === 'ftshot';
        if (b.dribble && j === main) { ik = true; hd.copy(ball); hd.y = Math.max(ball.y + 0.13, 0.8 * S); }
        else if (!b.dribble && (both || j === main)) { ik = true; hd.copy(ball); if ((shot || p.st === 'layup' || p.st === 'dunk') && j === main) { /* ダンクは、下から支えた手をボールの後ろへ回す */ const k = p.st === 'dunk' ? clamp((p.t / p.dur - 0.3) / 0.35, 0, 1) : 0, bk = 0.08 + 0.035 * k; hd.x -= cf * bk; hd.z -= sf * bk; hd.y -= 0.08 * (1 - k); } else { hd.x += sf * s * 0.13; hd.z -= cf * s * 0.13; } }
      } else if (p?.st === 'hang') { ik = true; hd.set(m.rimX(p.team) - m.dir[p.team] * 0.24, 3.08, z * 0.5 - cf * s * 0.13); }
      // 手を伸ばす割合。急に替えず、短い間に移す
      v.k[j] = clamp(v.k[j] + (ik ? dt / (g?.hold ? 0.05 : 0.11) : -dt / 0.2), 0, 1); const k = v.k[j] * v.k[j] * (3 - 2 * v.k[j]); if (!ik && k > 0) hd.set(x, y, z).add(v.at[j]);
      const rf = clamp((Math.max(o.arm[j], o.abd[j]) - 0.9) * 0.24, 0, 0.5), raise = rf + ((k > 0 ? clamp((hd.y - (W[2].elements[13] + 0.05)) * 0.9, b.dribble && own && j === main ? -0.16 : 0, 0.5) : rf) - rf) * k; node(c, W[2], rel(2, c), 0, 0, s * raise);
      const so = rel(c, up); node(up, W[c], so, -o.arm[j], 0, s * (o.abd[j] - raise));
      node(up + 1, W[up], down(up, up + 1), -o.elbow[j], 0, 0); node(up + 2, W[up + 1], down(up + 1, up + 2), -0.12, 0, 0);
      if (k > 0) {
        sh.setFromMatrixPosition(W[up]); fkE.setFromMatrixPosition(W[up + 1]); const we = W[up + 2].elements; fkH.set(we[12] - we[4] * 0.075, we[13] - we[5] * 0.075, we[14] - we[6] * 0.075); hd.lerpVectors(fkH, hd, k); const L1 = J[up].distanceTo(J[up + 1]) * S, L2 = (J[up + 1].distanceTo(J[up + 2]) + 0.075) * S; d.subVectors(hd, sh); const len = clamp(d.length(), 0.16, (L1 + L2) * 0.995); d.normalize(); hd.copy(sh).addScaledVector(d, len);
        const a = (L1 * L1 - L2 * L2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)); bend.set(sf * s * 0.75 - cf * 0.4, -0.8, -cf * s * 0.75 - sf * 0.4); bend.addScaledVector(d, -bend.dot(d)).normalize(); if (k < 1) { fkE.sub(sh); fkE.addScaledVector(d, -fkE.dot(d)); if (fkE.length() > 0.03) bend.lerp(fkE.normalize(), 1 - k).normalize(); } el.copy(sh).addScaledVector(d, a).addScaledVector(bend, h);
        const set = (n: number, from: THREE.Vector3, to: THREE.Vector3) => { const yy = from.clone().sub(to).normalize(); za.copy(bend).negate().addScaledVector(yy, bend.dot(yy)).normalize(); xa.crossVectors(yy, za); M.makeBasis(xa, yy, za); W[n].compose(from, q.setFromRotationMatrix(M), t.set(S, S, S)); };
        set(up, sh, el); set(up + 1, el, hd); node(up + 2, W[up + 1], down(up + 1, up + 2), b.dribble && j === main && p && own ? (-0.95 + 0.85 * (1 - this.bounce(m, p))) * k : -0.12 * (1 - k), 0, 0);
      }
      const he = W[up + 2].elements; v.at[j].set(he[12] - he[4] * 0.075 - x, he[13] - he[5] * 0.075 - y, he[14] - he[6] * 0.075 - z);
    }
    wear(r);
  }
}
