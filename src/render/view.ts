import * as THREE from 'three';
import { settings } from '../settings.ts';
import type { Match } from '../sim/match.ts';
import { BALL_R, RIM_Y } from '../sim/rules.ts';
import type { TeamData } from '../sim/types.ts';
import { clamp, hyp } from '../sim/util.ts';
import { kitsOf } from '../ui/kit.ts';
import { buildArena, courtOf, crowdMotion, disposeTree, type Arena } from './arena.ts';
import { PlayersView } from './players.ts';
import type { Level } from './quality.ts';
import type { ReplayPlayer } from './replay.ts';

export const CURSOR = ['#ffe03a', '#ff6f91'];
/** コートを斜めから見る角度。攻める側へ振る */
const YAW = 0.34;
/** 設定の大きさ（0〜1）からカメラの近さへ。0.5で1、一番寄ると1.4 */
export const nearOf = (z: number) => (z <= 0.5 ? z * 2 : 1 + (z - 0.5) * 0.8);
export class View {
  gl: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 160);
  private hemi = new THREE.HemisphereLight('#ffffff', '#c39a68', 1.7); private sun = new THREE.DirectionalLight('#fff6e6', 2.2);
  private players!: PlayersView; private ball: THREE.Mesh; private blob: THREE.Mesh; private land: THREE.Mesh; private rings: THREE.Mesh[] = []; private aim: THREE.Mesh;
  private arena: Arena | null = null; private match: Match | null = null; private look = new THREE.Vector3(); private near = 0.5; private time = 0; private level: Level = 'high'; private crowd = 0.1; private shake = 0; private netT = [9, 9]; private clockKey = '';
  /** カメラの向き。操作の向きも、これに合わせて回す */ yaw = 0;
  attract = false; show: ReplayPlayer | null = null; private shown: ReplayPlayer | null = null; private rl = new THREE.Vector3(); private rp = new THREE.Vector3(); /** 歓声の盛り上がり */ cheer = 0; /** パスの相手 */ target = -1; /** 練習の輪 */ marks: { x: number; z: number; r: number; on: boolean }[] = []; private spots: THREE.Mesh[] = [];
  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.toneMapping = THREE.NoToneMapping;
    const c = this.sun.shadow.camera; c.left = -19; c.right = 19; c.top = 13; c.bottom = -13; c.near = 5; c.far = 60; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.02; this.sun.shadow.intensity = 0.55; this.sun.position.set(3, 26, 5);
    this.scene.add(this.hemi, this.sun, this.sun.target);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d')!; g.fillStyle = '#e2702a'; g.fillRect(0, 0, 256, 128); g.fillStyle = 'rgb(120 50 10 / .35)'; for (let i = 0; i < 900; i++) g.fillRect((i * 97) % 256, (i * 57) % 128, 1, 1);
    g.strokeStyle = '#20130c'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); for (const x of [0, 64, 128, 192, 256]) { g.moveTo(x, 0); g.lineTo(x, 128); } g.stroke(); for (const x of [32, 160]) { g.beginPath(); g.ellipse(x, 64, 20, 44, 0, 0, 7); g.stroke(); }
    const bt = new THREE.CanvasTexture(cv); bt.colorSpace = THREE.SRGBColorSpace; this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 22, 16), new THREE.MeshLambertMaterial({ map: bt, emissive: '#3a1600' })); this.ball.castShadow = true;
    const flat = (geo: THREE.BufferGeometry, color: string, opacity: number, y: number) => { const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.position.y = y; this.scene.add(m); return m; };
    this.blob = flat(new THREE.CircleGeometry(0.15, 18), '#160b02', 0.45, 0.018); this.land = flat(new THREE.RingGeometry(0.34, 0.43, 28), '#ffffff', 0.75, 0.02); this.aim = flat(new THREE.RingGeometry(0.46, 0.53, 30), '#ffffff', 0.55, 0.02);
    for (const col of CURSOR) { // 足元の星の輪
      const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, r = i % 2 ? 0.27 : 0.56; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(r === 0.56 ? 0.56 : 0, 0); }
      const r = flat(new THREE.RingGeometry(0.52, 0.63, 34), col, 0.95, 0.024), st = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); r.add(st); this.rings.push(r);
    }
    this.scene.add(this.ball); for (let i = 0; i < 8; i++) { const s = flat(new THREE.RingGeometry(0.84, 1, 40), '#ffd23a', 1, 0.022); s.visible = false; this.spots.push(s); }
  }
  setMatch(m: Match, host: TeamData) {
    this.match = m; this.show = this.shown = null; this.crowd = 0.1;
    if (this.arena) { this.scene.remove(this.arena.group); disposeTree(this.arena.group); }
    const c = courtOf(host), k = kitsOf(m.o); this.arena = buildArena(c, m.o.rules, [k[0].shirt, k[1].shirt], Math.min(8, this.gl.capabilities.getMaxAnisotropy())); this.scene.add(this.arena.group);
    const bg = { theater: '#05070d', bowl: '#0d111c', arena: '#171d2c', hall: '#8f9ab0', gym: '#efe8d8' }[c.hall]; this.scene.background = new THREE.Color(bg); this.scene.fog = new THREE.Fog(bg, 38, c.hall === 'gym' ? 140 : 95);
    this.hemi.intensity = { theater: 1.35, bowl: 1.6, arena: 1.75, hall: 1.9, gym: 2.1 }[c.hall]; this.sun.intensity = { theater: 2.6, bowl: 2.4, arena: 2.2, hall: 1.8, gym: 1.5 }[c.hall];
    this.clockKey = ''; this.look.set(m.ball.x, 0, m.ball.z * 0.4); this.yaw = 0; this.thin(); this.netT = [9, 9];
  }
  swap(m: Match) { this.match = m; }
  setQuality(q: Level) { this.level = q; this.sun.castShadow = q === 'high'; if (this.players) this.players.blobs.visible = q !== 'high'; this.players?.lod(q === 'high' ? 0 : 1); this.thin(); this.resize(this.size[0], this.size[1]); }
  /** 体のデータを読み終えてから呼ぶ */
  dressed() { this.players = new PlayersView(); this.scene.add(this.players.group); }
  private size: [number, number] = [1, 1];
  private thin() { this.arena?.group.traverse((o) => { if (o.userData.crowd) (o as THREE.InstancedMesh).count = Math.floor(o.userData.crowd * { low: 0.4, mid: 0.75, high: 1 }[this.level]); }); }
  resize(w: number, h: number) { this.size = [w, h]; this.gl.setPixelRatio(Math.min(devicePixelRatio, { low: 1, mid: 1.5, high: 2 }[this.level])); this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = clamp(32 * Math.max(1, 1.62 / this.cam.aspect) ** 0.8, 32, 58); this.cam.updateProjectionMatrix(); }
  /** 網の揺れ、ダンクの衝撃 */
  hit(right: boolean, dunk: boolean) { this.netT[+right] = 0; if (dunk) this.shake = 1; this.cheer = Math.max(this.cheer, dunk ? 1 : 0.7); }
  private clocks(m: Match) { // ゴールの上の24秒計
    const s = m.shotOff() ? '' : String(Math.ceil(m.shot)), end = m.clock <= 0 && m.timeUp, key = `${s}|${Math.ceil(m.clock)}`; if (this.arena) for (const f of this.arena.flash) f.visible = end && (m.phase === 'break' || m.phase === 'over' || m.phase === 'live') && m.pt < 60;
    if (key === this.clockKey || !this.arena) return; this.clockKey = key;
    this.arena.group.traverse((o) => { if (o.name !== 'clock') return; const t = ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).map as THREE.CanvasTexture, g = (t.image as HTMLCanvasElement).getContext('2d')!; g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, 128, 96); g.fillStyle = '#ff4a2a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 62px Arial,sans-serif'; g.fillText(s, 64, 58); g.fillStyle = '#ffd23a'; g.font = '900 24px Arial,sans-serif'; const c = Math.ceil(m.clock); g.fillText(`${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`, 64, 15); t.needsUpdate = true; });
  }
  private glide = { m: null as Match | null, key: '', off: new THREE.Vector3(), t: 0, dur: 0.1, at: [0, 0, 0], last: [0, 0, 0] };
  render(alpha: number, dt: number) {
    const show = this.show, m = show ? show.clip.m : this.match; if (!m || !this.arena) return; if (show) alpha = show.k;
    this.time += dt; this.cheer = Math.max(0, this.cheer - dt * 0.28); const lift = show ? 0.7 : m.phase === 'over' ? 0.9 : Math.max(this.cheer, 0.07); this.crowd += (lift - this.crowd) * Math.min(1, dt * 4); crowdMotion.time.value = this.time * 2; crowdMotion.wave.value = this.level === 'low' ? 0 : this.crowd;
    const b = m.ball, bl = this.glide, key = `${b.st}${b.owner}${b.dribble}${m.carry}${b.owner >= 0 ? `${m.p[b.owner]?.st}${m.p[b.owner]?.side}` : ''}`, own = m.p[b.owner >= 0 ? b.owner : m.carry], fresh = bl.last[0] !== b.ox || bl.last[1] !== b.oy || bl.last[2] !== b.oz, was = this.ball.position, drib = b.st === 'held' && b.dribble;
    // 持ち手や動きが替わったコマは、間を埋めずに新しい場所を使い、見た目のずれを短い間に消す（手から手へ、ボールが飛び移らない）
    const cut = bl.m !== m, turn = key !== bl.key || (fresh && !!own && Math.hypot(b.x - b.ox - own.x + own.ox, b.y - b.oy - own.y + own.oy, b.z - b.oz - own.z + own.oz) > 0.22); bl.last = [b.ox, b.oy, b.oz]; if (turn) bl.at = [b.ox, b.oy, b.oz]; bl.m = m; bl.key = key; const a = bl.at[0] === b.ox && bl.at[1] === b.oy && bl.at[2] === b.oz ? 1 : alpha;
    const ux = b.ox + (b.x - b.ox) * a, uy = b.oy + (b.y - b.oy) * a, uz = b.oz + (b.z - b.oz) * a, high = drib ? BALL_R + (uy - BALL_R) * 1.15 : uy; // ドリブルは、遠くからでも弾んで見えるように少し高く描く
    if (turn) { bl.off.set(was.x - ux, was.y - high, was.z - uz); const l = bl.off.length(); bl.t = 0; bl.dur = b.st === 'pass' || b.st === 'shot' ? 0.09 : 0.11 + Math.min(0.13, l * 0.12); if (cut || l > 2.2) bl.off.set(0, 0, 0); } else bl.t += dt;
    const g = Math.max(0, 1 - bl.t / bl.dur), gk = g * g * (3 - 2 * g), bx = ux + bl.off.x * gk, by = high + bl.off.y * gk, bz = uz + bl.off.z * gk, mx = bx - was.x, mz = bz - was.z, d = hyp(mx, mz);
    // 床に近いほど影を濃くする
    this.ball.position.set(bx, Math.max(BALL_R, by), bz); if (b.st !== 'held' && d > 0.001 && d < 2) this.ball.rotateOnWorldAxis(new THREE.Vector3(-mz / d, 0, mx / d), Math.min(0.5, d / BALL_R / 3)); else if (b.dribble) this.ball.rotateX(dt * 3);
    this.players.update(m, alpha, dt, this.time, this.ball.position);
    this.blob.position.x = bx; this.blob.position.z = bz; this.blob.scale.setScalar(drib ? 1.3 - Math.min(0.45, by * 0.45) : 1 + by * 0.16); (this.blob.material as THREE.MeshBasicMaterial).opacity = drib ? 0.8 / (1 + Math.max(0, by - BALL_R) * 1.9) : 0.45 / (1 + by * 0.35);
    // こぼれ球の落ちる所
    const drop = !show && b.st === 'loose' && b.y > 1.6 && m.phase === 'live'; this.land.visible = drop; if (drop) { const T = (b.vy + Math.sqrt(b.vy * b.vy + 19.6 * Math.max(0, b.y - 1.9))) / 9.8; this.land.position.x = b.x + b.vx * T; this.land.position.z = b.z + b.vz * T; }
    for (const t of [0, 1]) { const r = this.rings[t], c = m.p[m.ctrl[t]]; r.visible = !show && !this.attract && m.o.humans[t] && !!c && m.phase !== 'break' && m.phase !== 'over'; if (r.visible) { const q = this.players.pos[c.id]; r.position.x = q.x; r.position.z = q.z; r.rotation.y = this.time * 1.2; r.scale.setScalar(c.run ? 1.18 : 1); } }
    this.aim.visible = !show && !this.attract && this.target >= 0 && !!m.p[this.target]; if (this.aim.visible) { const q = this.players.pos[this.target]; this.aim.position.x = q.x; this.aim.position.z = q.z; }
    this.spots.forEach((s, i) => { const k = this.marks[i]; s.visible = !!k && !show; if (k) { s.position.x = k.x; s.position.z = k.z; s.scale.setScalar(k.r * (k.on ? 1 + Math.sin(this.time * 5) * 0.06 : 0.8)); (s.material as THREE.MeshBasicMaterial).opacity = k.on ? 0.95 : 0.35; } });
    this.arena.nets.forEach((n, i) => { const t = (this.netT[i] += dt), k = t < 1.1 ? Math.exp(-t * 3.6) : 0; n.scale.set(1 + k * 0.32 * Math.sin(t * 24), 1 - k * 0.42 * Math.cos(t * 17), 1 + k * 0.32 * Math.sin(t * 24)); });
    const hang = m.p.find((p) => p.st === 'hang'); this.arena.rims.forEach((r, i) => { const h = hang && hang.x > 0 === !!i, a = (i ? 1 : -1) * ((h ? -0.12 : 0) + (this.netT[i] < 0.7 && this.shake > 0 ? Math.sin(this.netT[i] * 40) * 0.05 * (0.7 - this.netT[i]) : 0)); r.rotation.z += (a - r.rotation.z) * Math.min(1, dt * 20); r.position.y = RIM_Y; });
    if (!show) this.clocks(m); this.arena.group.traverse((o) => { if (o.name === 'led') { const t = ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).map!; t.offset.x = Math.floor(this.time / 7) / 6 + clamp((this.time % 7) * 2 - 1, 0, 1) / 6; } });
    // カメラ
    this.shake = Math.max(0, this.shake - dt * 2.2); const dir = m.phase === 'tip' ? 0 : m.dir[m.poss], z0 = this.attract ? 0.25 : nearOf(settings.zoom); this.near += (z0 - this.near) * (1 - Math.exp(-4 * dt));
    const wantYaw = this.attract ? Math.sin(this.time * 0.13) * 0.5 : m.phase === 'ft' ? dir * 0.62 : dir * YAW, front = clamp(bx * dir, 0, 7); this.yaw += (wantYaw - this.yaw) * (1 - Math.exp(-1.7 * dt));
    const lim = m.R.hl - 3.6 - this.near * -1.6, tx = clamp(bx + dir * (2.4 - front * 0.12), -lim, lim), tz = clamp(bz * (0.38 + this.near * 0.3) - 0.3, -4.4, 4.8), k = 1 - Math.exp(-3.2 * dt); this.look.x += (tx - this.look.x) * k; this.look.z += (tz - this.look.z) * k;
    const dist = 27 - this.near * 13.5, h = 11.2 - this.near * 4.9, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), up = 1.15 + this.near * 0.25;
    this.cam.position.set(this.look.x - sy * dist, h, this.look.z + cy * dist); this.cam.lookAt(this.look.x, up, this.look.z);
    if (show) this.replayCam(show, bx, by, bz, dt); else this.shown = null;
    if (this.shake > 0) { this.cam.position.y += Math.sin(this.time * 70) * 0.05 * this.shake; this.cam.position.x += Math.cos(this.time * 57) * 0.04 * this.shake; }
    this.gl.render(this.scene, this.cam);
  }
  private replayCam(s: ReplayPlayer, x: number, y: number, z: number, dt: number) {
    const m = s.clip.m, end = Math.sign(s.clip.f[s.clip.at][0]) || 1, rim = end * (m.R.hl - m.R.rim), v = s.cam % 3, t = new THREE.Vector3();
    if (v === 0) t.set(rim - end * 3.2, 2.1, 6.4); else if (v === 1) t.set(rim + end * 2.6, 4.3, -3.6); else t.set(rim - end * 7.5, 1.7, clamp(z * 0.5, -3, 3) + 4.6);
    const far = hyp(x - rim, z) > 7; if (far && v !== 2) t.lerp(new THREE.Vector3(x - end * 1, 3.2, z + 6), 0.55);
    const wide = s.clip.kind === 'shot' || s.clip.kind === 'block', k = wide ? 0.85 : 0.6; if (wide) t.set(x - end * (v === 1 ? 3.5 : 6.2), 3.3, clamp(z + 6.2, 1, 8)); // 外からのシュートとブロックは、引いてボールを追う
    if (this.shown !== s) { this.shown = s; this.rl.set(x, 1.6, z); this.rp.copy(t); } this.rp.lerp(t, 1 - Math.exp(-4 * dt)); this.rl.lerp(t.set(x * k + rim * (1 - k), Math.max(1.5, y * 0.75 + 0.35), z * (wide ? 0.9 : 0.7)), 1 - Math.exp(-7 * dt)); this.cam.position.copy(this.rp); this.cam.lookAt(this.rl);
  }
  screenOf(id: number, up = 2.35) { const v = this.players.pos[id].clone(); v.y += up; v.project(this.cam); const x = (v.x + 1) / 2, y = (1 - v.y) / 2, cx = clamp(x, 0.04, 0.96), cy = clamp(y, 0.12, 0.94); return { x: cx, y: cy, edge: cx !== x || cy !== y }; }
}
