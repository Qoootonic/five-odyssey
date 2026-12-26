import * as THREE from 'three';
import { RIM_R, RIM_Y, RULES, type RuleId } from '../sim/rules.ts';
import type { TeamData } from '../sim/types.ts';
import { lum } from '../ui/color.ts';
import { drawEmblem } from '../ui/emblem.ts';
import { mix } from '../ui/kit.ts';

/**
 * コートと会場。床の木、塗り、中央の絵柄、客席の大きさは、ホームチームごとに決まる。
 * 本物のコートの図柄は使わず、チームの色と、このゲームのエンブレムから作る
 */
export type Wood = 'maple' | 'oak' | 'parquet' | 'walnut' | 'two' | 'ash';
export type Art = 'ring' | 'rays' | 'wave' | 'stripe' | 'peaks' | 'star';
export type Hall = 'theater' | 'bowl' | 'arena' | 'hall' | 'gym';
export interface Court { wood: Wood; art: Art; hall: Hall; key: 'fill' | 'edge' | 'dark'; c1: string; c2: string; code: string; name: string; /** 柄の乱数のもと */ seed: string; logo?: HTMLImageElement; team: TeamData }
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return (h ^ (h >>> 13)) >>> 0; };
const WOODS: Wood[] = ['maple', 'oak', 'parquet', 'walnut', 'two', 'ash'], ARTS: Art[] = ['ring', 'rays', 'wave', 'stripe', 'peaks', 'star'];
export const WOOD_NAME: Record<Wood, string> = { maple: '明るいメープル', oak: 'あめ色のオーク', parquet: '寄木', walnut: '濃いウォルナット', two: '2色張り', ash: '灰色がかったアッシュ' };
export const HALL_NAME: Record<Hall, string> = { theater: '客席の暗い大アリーナ', bowl: '大アリーナ', arena: 'アリーナ', hall: '市民アリーナ', gym: '体育館' };
const logos = new Map<string, HTMLImageElement>();
/** 自分用のエンブレムを、床に描けるように先に開いておく */
export const loadLogos = (l: TeamData[]) => Promise.all(l.map((t) => t.logo && !logos.has(t.logo) ? new Promise<void>((ok) => { const i = new Image(512, 512); i.onload = () => { logos.set(t.logo!, i); ok(); }; i.onerror = () => ok(); setTimeout(ok, 4000); i.src = t.logo!; }) : null));
export function courtOf(t: TeamData): Court {
  const h = Math.abs(hash(t.id)), n = Math.abs(hash(`${t.id}:x`));
  const hall: Hall = t.league === 'NBA' ? (n % 2 ? 'theater' : 'bowl') : t.league === 'PREMIER' ? (n % 3 ? 'arena' : 'theater') : t.league === 'ONE' ? (n % 3 ? 'hall' : 'arena') : n % 4 ? 'gym' : 'hall';
  return { wood: WOODS[h % WOODS.length], art: ARTS[(h >>> 4) % ARTS.length], key: (['fill', 'fill', 'edge', 'dark'] as const)[n % 4], hall, c1: t.c1, c2: t.c2, code: t.code, name: t.short, seed: t.key ?? t.code, logo: t.logo ? logos.get(t.logo) : undefined, team: t };
}
const PX = 72; // 1mあたりの画素
const TONE: Record<Wood, [string, string, string]> = { // 基本の色、木目の濃淡
  maple: ['#dcaf74', '#e7bf87', '#cd9c60'], oak: ['#c98c4b', '#d89c5a', '#b87a3c'], parquet: ['#d3a062', '#e2b478', '#bd8748'], walnut: ['#8a5a36', '#99683f', '#77492a'], two: ['#dcaf74', '#e7bf87', '#cd9c60'], ash: ['#c7ae8e', '#d3bc9e', '#b59b7a'],
};
function floorTex(c: Court, rules: RuleId, W: number, H: number, aniso: number) {
  const R = RULES[rules], cv = document.createElement('canvas'); cv.width = Math.round(W * PX); cv.height = Math.round(H * PX);
  const g = cv.getContext('2d')!; let s = hash(c.seed) >>> 0; const rnd = () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
  g.scale(PX, PX); g.translate(W / 2, H / 2);
  const dark = lum(c.c1) > 0.55 ? c.c2 : c.c1, line = '#ffffff';
  const planks = (t: [string, string, string]) => {
    g.fillStyle = t[0]; g.fillRect(-W / 2, -H / 2, W, H);
    if (c.wood === 'parquet') { const q = 1.27; for (let x = -W / 2, i = 0; x < W / 2; x += q, i++) for (let y = -H / 2, j = 0; y < H / 2; y += q, j++) for (let k = 0; k < 5; k++) { g.fillStyle = t[(rnd() * 3) | 0]; g.globalAlpha = 0.8; if ((i + j) % 2) g.fillRect(x, y + (k * q) / 5, q, q / 5 - 0.012); else g.fillRect(x + (k * q) / 5, y, q / 5 - 0.012, q); } }
    else for (let y = -H / 2; y < H / 2; y += 0.12) for (let x = -W / 2 - rnd() * 2; x < W / 2;) { const l = 0.9 + rnd() * 1.6; g.fillStyle = t[(rnd() * 3) | 0]; g.globalAlpha = 0.45 + rnd() * 0.4; g.fillRect(x, y, l - 0.01, 0.112); x += l; }
    g.globalAlpha = 1;
  };
  planks(TONE[c.wood]);
  const arc = (sx: number) => { // 3点の線の内側
    const st = R.rim + Math.sqrt(R.arc ** 2 - R.corner ** 2), bx = sx * R.hl, cx = sx * (R.hl - R.rim), a = Math.asin(R.corner / R.arc);
    g.beginPath(); g.moveTo(bx, -R.corner); g.lineTo(bx - sx * st, -R.corner); if (sx > 0) g.arc(cx, 0, R.arc, Math.PI + a, Math.PI - a, true); else g.arc(cx, 0, R.arc, -a, a); g.lineTo(bx, R.corner);
  };
  // 外枠
  g.fillStyle = dark; g.beginPath(); g.rect(-W / 2, -H / 2, W, H); g.rect(-R.hl, -R.hw, R.hl * 2, R.hw * 2); g.fill('evenodd');
  g.save(); g.beginPath(); g.rect(-R.hl, -R.hw, R.hl * 2, R.hw * 2); g.clip();
  // 床いっぱいの薄い絵柄
  g.fillStyle = dark; g.strokeStyle = dark; g.globalAlpha = c.wood === 'walnut' ? 0.3 : 0.13;
  if (c.art === 'rays') for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 20, a, a + Math.PI / 18); g.fill(); }
  else if (c.art === 'wave') for (let i = -4; i < 5; i++) { g.lineWidth = 0.55; g.beginPath(); for (let x = -15; x <= 15; x += 0.25) g.lineTo(x, i * 1.9 + Math.sin(x * 0.7 + i) * 0.6); g.stroke(); }
  else if (c.art === 'stripe') for (let i = -5; i < 6; i++) { g.beginPath(); g.moveTo(i * 3 - 3, 9); g.lineTo(i * 3 + 3, -9); g.lineTo(i * 3 + 4.1, -9); g.lineTo(i * 3 - 1.9, 9); g.fill(); }
  else if (c.art === 'peaks') { g.beginPath(); g.moveTo(-15, 8); for (let x = -15, k = 0; x <= 15; x += 1.5, k++) g.lineTo(x, k % 2 ? 1 + rnd() * 2 : -2 - rnd() * 4); g.lineTo(15, 8); g.fill(); }
  else if (c.art === 'star') for (const [x, y, r] of [[-8.5, -5, 1.6], [8.5, 5, 1.6], [-8.5, 5, 1], [8.5, -5, 1], [0, 0, 5.4]]) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); }
  else { g.lineWidth = 0.7; g.beginPath(); g.arc(0, 0, 4.4, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 6.2, 0, 7); g.stroke(); }
  g.globalAlpha = 1;
  for (const sx of [-1, 1]) {
    if (c.wood === 'two') { arc(sx); g.closePath(); g.fillStyle = 'rgb(110 58 20 / .42)'; g.fill(); }
    const x = sx > 0 ? R.hl - R.ft : -R.hl;
    if (c.key !== 'edge') { g.fillStyle = c.key === 'dark' ? '#20242e' : dark; g.fillRect(x, -R.lane, R.ft, R.lane * 2); }
    else { g.fillStyle = dark; g.globalAlpha = 0.9; g.fillRect(x, -R.lane, R.ft, 0.5); g.fillRect(x, R.lane - 0.5, R.ft, 0.5); g.globalAlpha = 1; }
  }
  // 中央の絵柄
  const cr = R.circle; g.fillStyle = dark; g.beginPath(); g.arc(0, 0, cr, 0, 7); g.fill();
  g.strokeStyle = c.c2 === dark ? c.c1 : c.c2; g.lineWidth = 0.14; g.beginPath(); g.arc(0, 0, cr * 0.84, 0, 7); g.stroke();
  if (c.logo) { // エンブレムは、どんな色でも見えるように白い丸の上に置く
    g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, cr * 0.84, 0, 7); g.fill(); g.stroke(); const w = c.logo.naturalWidth || 1, h = c.logo.naturalHeight || 1, k = (cr * 1.36) / Math.max(w, h); g.drawImage(c.logo, (-w * k) / 2, (-h * k) / 2, w * k, h * k);
  } else { g.fillStyle = mix(c.c1, '#ffffff', 0.82); g.beginPath(); g.arc(0, 0, cr * 0.84, 0, 7); g.fill(); g.stroke(); drawEmblem(g, c.team, cr * 1.42); }
  g.fillStyle = lum(dark) > 0.55 ? '#1b2030' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  // 線
  g.strokeStyle = c.wood === 'ash' && c.key === 'edge' ? '#1c2233' : line; g.lineWidth = 0.055; g.beginPath(); g.moveTo(0, -R.hw); g.lineTo(0, R.hw); g.stroke(); g.beginPath(); g.arc(0, 0, cr, 0, 7); g.stroke();
  for (const sx of [-1, 1]) {
    const cx = sx * (R.hl - R.rim), fx = sx * (R.hl - R.ft); arc(sx); g.stroke();
    g.strokeRect(Math.min(fx, sx * R.hl), -R.lane, R.ft, R.lane * 2);
    g.beginPath(); g.arc(fx, 0, R.circle, sx > 0 ? Math.PI / 2 : -Math.PI / 2, sx > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke();
    if (rules === 'NBA') { g.setLineDash([0.38, 0.38]); g.beginPath(); g.arc(fx, 0, R.circle, sx > 0 ? -Math.PI / 2 : Math.PI / 2, sx > 0 ? Math.PI / 2 : Math.PI * 1.5); g.stroke(); g.setLineDash([]); }
    g.beginPath(); g.arc(cx, 0, R.ra, sx > 0 ? Math.PI / 2 : -Math.PI / 2, sx > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke();
    for (const u of [2.2, 3.05, 3.9, 4.75]) for (const q of [-1, 1]) { g.beginPath(); g.moveTo(sx * (R.hl - u), q * R.lane); g.lineTo(sx * (R.hl - u), q * (R.lane + 0.15)); g.stroke(); }
  }
  g.restore();
  g.strokeStyle = line; g.lineWidth = 0.06; g.strokeRect(-R.hl, -R.hw, R.hl * 2, R.hw * 2);
  // 外枠の文字
  g.fillStyle = lum(dark) > 0.55 ? '#1b2030' : '#ffffff'; g.globalAlpha = 0.92; const word = (t: string, x: number, y: number, r: number, h: number) => { g.save(); g.translate(x, y); g.rotate(r); g.scale(0.02, 0.02); g.font = `900 ${h * 50}px "Hiragino Sans","Noto Sans JP","Arial Black",sans-serif`; g.fillText(t, 0, 0); g.restore(); };
  word(c.name, -7.4, R.hw + 0.95, 0, 0.85); word(c.name, 7.4, R.hw + 0.95, 0, 0.85); word(c.code, -R.hl - 0.95, 0, -Math.PI / 2, 1); word(c.code, R.hl + 0.95, 0, Math.PI / 2, 1); g.globalAlpha = 1;
  // 照明の映り込み
  for (const x of [-9.5, -3.2, 3.2, 9.5]) { const l = g.createRadialGradient(x, -2, 0, x, -2, 4.6); l.addColorStop(0, 'rgb(255 255 255 / .17)'); l.addColorStop(1, 'rgb(255 255 255 / 0)'); g.fillStyle = l; g.fillRect(-W / 2, -H / 2, W, H); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
}
// 看板の文字はすべて架空
const ADS = ['ODYSSEY', 'ナナホシ食堂', 'そらいろ銀行', 'HOSHI SHOES', 'カモメ交通', 'みずたま電機', 'YAMABIKO', 'ひなた不動産', 'TOBIRA CAMERA', 'こだまソーダ'];
function boardTex(c: Court) {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 64; const g = cv.getContext('2d')!, dark = lum(c.c1) > 0.55 ? c.c2 : c.c1, o = hash(c.seed) % ADS.length;
  for (let i = 0; i < 6; i++) { const a = i % 3 === 0; g.fillStyle = a ? dark : i % 3 === 1 ? '#f4f6fb' : '#141a2c'; g.fillRect((i * 2048) / 6, 0, 2048 / 6 + 1, 64); g.fillStyle = a ? (lum(dark) > 0.55 ? '#111' : '#fff') : i % 3 === 1 ? '#18213a' : '#ffd23a'; g.font = '900 38px "Hiragino Sans","Noto Sans JP",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a ? c.name : ADS[(o + i) % ADS.length], ((i + 0.5) * 2048) / 6, 34, 310); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
export const crowdMotion = { time: { value: 0 }, wave: { value: 0 } };
/** 座っている観客。頭・髪・胴・腕・脚を1つの形にまとめ、部分ごとに色を変える */
function crowdMesh(n: number) {
  const part = (g: THREE.BufferGeometry, k: number) => ({ g: g.index ? g.toNonIndexed() : g, k }), limb = (r1: number, r2: number, l: number) => new THREE.CylinderGeometry(r1, r2, l, 5, 1, true);
  const body = new THREE.LatheGeometry([[0.13, 0], [0.15, 0.14], [0.185, 0.36], [0.17, 0.45], [0.06, 0.5], [0.05, 0.56]].map(([x, y]) => new THREE.Vector2(x, y)), 8).scale(1.12, 1, 0.72);
  const list = [part(body, 0), part(new THREE.IcosahedronGeometry(0.105, 1).scale(0.88, 1.15, 1).translate(0, 0.665, 0.01), 1), part(new THREE.SphereGeometry(0.115, 7, 4, 0, 7, 0, 1.75).scale(0.92, 1.15, 1).rotateX(-0.45).translate(0, 0.675, -0.005), 2)];
  for (const s of [-1, 1]) list.push(part(limb(0.05, 0.042, 0.3).rotateX(0.25).translate(s * 0.215, 0.3, -0.02), 0), part(limb(0.036, 0.04, 0.26).rotateX(-1.2).translate(s * 0.185, 0.16, 0.12), 1), part(limb(0.075, 0.06, 0.42).rotateX(-1.5).translate(s * 0.1, 0.05, 0.2), 3));
  const g = new THREE.BufferGeometry(), tot = list.reduce((a, l) => a + l.g.attributes.position.count, 0), P = new Float32Array(tot * 3), Q = new Float32Array(tot * 3), h = new Float32Array(tot); let o = 0;
  for (const l of list) { const c = l.g.attributes.position.count; P.set(l.g.attributes.position.array as Float32Array, o * 3); Q.set(l.g.attributes.normal.array as Float32Array, o * 3); h.fill(l.k, o, o + c); o += c; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('isHead', new THREE.BufferAttribute(h, 1));
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (s) => {
    s.uniforms.uT = crowdMotion.time; s.uniforms.uW = crowdMotion.wave;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n#define ph (instanceMatrix[3][0] * 7.0 + instanceMatrix[3][2] * 13.0)\nattribute float isHead; attribute vec3 skin; uniform float uT; uniform float uW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += max(0.0, sin(uT * 4.0 + ph)) * uW * 0.34;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nfloat hr = fract(sin(ph) * 91.7); vec3 hc = hr < .7 ? vec3(.012, .01, .01) : hr < .9 ? vec3(.06, .035, .02) : vec3(.3); float dk = max(skin.r, .05) / .7; if (isHead > 2.5) vColor.rgb = (fract(hr * 7.) < .5 ? vec3(.02, .03, .06) : vec3(.05)) * dk; else if (isHead > 1.5) vColor.rgb = hc * dk; else if (isHead > .5) vColor.rgb = skin;');
  };
  const m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; return m;
}
export interface Arena { group: THREE.Group; nets: THREE.Mesh[]; rims: THREE.Object3D[]; hall: Hall; flash: THREE.Mesh[] }
export function buildArena(c: Court, rules: RuleId, colors: [string, string], aniso = 8): Arena {
  const R = RULES[rules], group = new THREE.Group(), W = R.hl * 2 + 4.4, H = R.hw * 2 + 4, nets: THREE.Mesh[] = [], rims: THREE.Object3D[] = [], flash: THREE.Mesh[] = [];
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, p: THREE.Object3D = group) => { o.position.set(x, y, z); p.add(o); return o; };
  const lam = (color: string, more: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...more }), box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const gym = c.hall === 'gym', small = gym || c.hall === 'hall', dim = c.hall === 'theater' ? 0.42 : c.hall === 'bowl' ? 0.72 : 1, dark = lum(c.c1) > 0.55 ? c.c2 : c.c1;
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ map: floorTex(c, rules, W, H, aniso), specular: '#3a3a3a', shininess: 42 }))); floor.receiveShadow = true; floor.name = 'floor';
  const base = add(new THREE.Mesh(new THREE.PlaneGeometry(140, 110).rotateX(-Math.PI / 2), lam(gym ? '#b98a55' : small ? '#5d6778' : '#1d2230')), 0, -0.02, 0); base.receiveShadow = true;
  // ゴール
  for (const s of [-1, 1]) {
    const g = add(new THREE.Group(), s * (R.hl - R.rim)), pad = lam(dark), metal = lam('#2b3040');
    const bx = s * (R.rim - 1.22);
    const glass = add(box(0.04, 1.07, 1.83, new THREE.MeshLambertMaterial({ color: '#dff2ff', transparent: true, opacity: 0.32, depthWrite: false })), bx, 3.42, 0, g); glass.renderOrder = 2;
    const edge = (w: number, h: number, y: number, z: number, col = '#ffffff') => add(box(0.05, h, w, new THREE.MeshBasicMaterial({ color: col })), bx - s * 0.005, y, z, g);
    edge(1.83, 0.05, 2.9, 0); edge(1.83, 0.05, 3.95, 0); edge(0.05, 1.07, 3.42, 0.9); edge(0.05, 1.07, 3.42, -0.9); edge(0.61, 0.045, 3.12, 0); edge(0.61, 0.045, 3.53, 0); edge(0.045, 0.45, 3.32, 0.29); edge(0.045, 0.45, 3.32, -0.29);
    add(box(0.07, 0.09, 1.83, pad), bx, 2.85, 0, g);
    // ブザーで光る縁
    const f = add(box(0.06, 1.13, 1.89, new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0.55, depthWrite: false })), bx + s * 0.03, 3.42, 0, g); f.visible = false; flash.push(f);
    const rim = add(new THREE.Group(), 0, RIM_Y, 0, g); rims.push(rim);
    const ring = add(new THREE.Mesh(new THREE.TorusGeometry(RIM_R + 0.012, 0.014, 8, 28).rotateX(Math.PI / 2), lam('#ff5a1f', { emissive: '#7a2000' })), 0, 0, 0, rim); ring.castShadow = true;
    add(box(0.18, 0.03, 0.12, lam('#ff5a1f')), s * (RIM_R + 0.07), 0, 0, rim);
    const ng = new THREE.CylinderGeometry(RIM_R, RIM_R * 0.55, 0.42, 14, 5, true).translate(0, -0.21, 0);
    const net = add(new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ map: netTex(), transparent: true, side: THREE.DoubleSide, alphaTest: 0.35 })), 0, -0.01, 0, rim); nets.push(net);
    // 支柱と、台のクッション
    const arm = add(box(1.7, 0.14, 0.2, metal), bx + s * 0.85, 3.1, 0, g); arm.rotation.z = s * -0.18; const a2 = add(box(2.6, 0.2, 0.3, metal), bx + s * 1.9, 1.9, 0, g); a2.rotation.z = s * -1.02;
    add(box(1.7, 0.9, 1.1, lam('#222838')), bx + s * 2.6, 0.45, 0, g); add(box(0.35, 1.7, 0.7, pad), bx + s * 1.75, 0.85, 0, g).castShadow = true;
    // 24秒計
    const sc = document.createElement('canvas'); sc.width = 128; sc.height = 96; const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; const sb = add(new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.46), new THREE.MeshBasicMaterial({ map: st })), bx + s * 0.1, 4.3, 0, g); sb.rotation.y = -s * Math.PI / 2; sb.name = 'clock'; const cs = add(box(0.1, 0.52, 0.68, metal), bx + s * 0.17, 4.3, 0, g); cs.castShadow = false;
  }
  // コート脇：看板、記録席、ベンチ
  const bt = boardTex(c), far = -(H / 2) - (gym ? 1 : 1.3);
  if (!gym) {
    const t1 = bt.clone(); t1.repeat.set(1, 1); const led = add(new THREE.Mesh(new THREE.PlaneGeometry(W, 0.82), new THREE.MeshBasicMaterial({ map: t1 })), 0, 0.45, far + 0.05); led.name = 'led'; add(box(W, 0.86, 0.12, lam('#151a28')), 0, 0.43, far - 0.03);
    for (const s of [-1, 1]) { const t2 = bt.clone(); t2.repeat.set(0.5, 1); const e = add(new THREE.Mesh(new THREE.PlaneGeometry(H * 0.36, 0.8), new THREE.MeshBasicMaterial({ map: t2 })), s * (W / 2 + 1.1), 0.44, -H * 0.31); e.rotation.y = -s * Math.PI / 2; e.name = 'led'; }
  } else { const tb = add(box(6, 0.75, 0.6, lam('#f3f0e6')), 0, 0.38, far + 0.4); tb.castShadow = true; }
  // 客席
  const rows = { theater: 15, bowl: 16, arena: 12, hall: 7, gym: 3 }[c.hall], people: [number, number, number, number][] = [], step = lam(gym ? '#8b6b45' : c.hall === 'theater' ? '#161a26' : '#39425a'), rnd = Math.random;
  const seat = lam(dark); seat.color.multiplyScalar(dim * 0.8);
  const full = { theater: 0.96, bowl: 0.93, arena: 0.86, hall: 0.72, gym: 0.7 }[c.hall];
  const bank = (cx: number, cz: number, len: number, rot: number, n: number, y0: number) => {
    const g = add(new THREE.Group(), cx, 0, cz); g.rotation.y = rot;
    for (let r = 0; r < n; r++) {
      const y = y0 + r * 0.46, z = -r * 0.86; add(box(len + (small ? 0 : r * 1.1), 0.46, 0.9, step), 0, y - 0.23, z, g); add(box(len + (small ? 0 : r * 1.1), 0.34, 0.08, seat), 0, y + 0.34, z - 0.3, g);
      const L = len + (small ? 0 : r * 1.1); for (let x = -L / 2 + 0.4; x < L / 2 - 0.3; x += 0.58) if (rnd() < full && Math.abs((x + 200) % 9 - 4.5) > 0.5) people.push([cx + Math.cos(rot) * x + Math.sin(rot) * z, y + 0.12, cz - Math.sin(rot) * x + Math.cos(rot) * z, rot]);
    }
  };
  if (gym) { bank(0, far - 1.6, W * 0.86, 0, rows, 0.5); }
  else { bank(0, far - 1.4, W + 2, 0, rows, 0.42); for (const s of [-1, 1]) bank(s * (W / 2 + 2.6), 0, H + (small ? 0 : 3), -s * Math.PI / 2, small ? 4 : Math.min(12, rows), 0.42); }
  const cm = crowdMesh(people.length), col = new THREE.Color(), M = new THREE.Matrix4(), skin = new Float32Array(people.length * 3), SK = ['#f2cba6', '#e0a878', '#b07a4e', '#7a5236'], WEAR = [dark, dark, dark, c.c2, colors[1], '#f2f2f2', '#2b3350', '#c9c9d4', '#8b2f2f', '#d8b34a', '#36405c'];
  for (let i = people.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [people[i], people[j]] = [people[j], people[i]]; }
  people.forEach(([x, y, z, r], i) => { M.makeRotationY(r); M.setPosition(x, y, z); cm.setMatrixAt(i, M); cm.setColorAt(i, col.set(WEAR[(rnd() * WEAR.length) | 0]).multiplyScalar(dim * (0.8 + rnd() * 0.3))); col.set(SK[(rnd() * 4) | 0]).multiplyScalar(dim); skin.set([col.r, col.g, col.b], i * 3); });
  cm.geometry.setAttribute('skin', new THREE.InstancedBufferAttribute(skin, 3)); cm.userData.crowd = people.length; group.add(cm);
  // 壁と天井
  if (small) {
    const wz = far - (gym ? 5.4 : 9.5), wall = lam(gym ? '#e6dcc6' : '#aeb7c8'), wh = 11; add(box(W + 26, wh, 0.3, wall), 0, wh / 2, wz); for (const s of [-1, 1]) add(box(0.3, wh, 44, wall), s * (W / 2 + (gym ? 4.5 : 9)), wh / 2, 0);
    if (gym) { add(box(W + 26, 2.2, 0.36, lam('#9a7044')), 0, 1.1, wz); for (let x = -15; x <= 15; x += 5) { add(box(3.4, 2.4, 0.1, new THREE.MeshBasicMaterial({ color: '#cfeaff' })), x, 6.2, wz + 0.2); add(box(0.08, 2.4, 0.14, lam('#ffffff')), x, 6.2, wz + 0.22); } }
    const bn = lam(dark); for (const x of gym ? [-12.5, -7.5, 7.5, 12.5] : [-13, -8, -3, 3, 8, 13]) add(box(1.3, 2.6, 0.06, bn), x, gym ? 3.6 : 7.4, wz + 0.3);
    if (gym) add(new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1), new THREE.MeshBasicMaterial({ map: bannerTex(c) })), 0, 3.8, wz + 0.25);
  } else {
    add(box(170, 50, 0.3, new THREE.MeshBasicMaterial({ color: c.hall === 'theater' ? '#070910' : '#131826' })), 0, 20, far - 24);
    // 上の段の光る帯と、つり下げた画面
    const rt = bt.clone(); rt.repeat.set(2, 1); const rib = add(new THREE.Mesh(new THREE.PlaneGeometry(80, 1.1), new THREE.MeshBasicMaterial({ map: rt })), 0, rows * 0.46 + 2.3, far - rows * 0.86 - 1.2); rib.name = 'led';
    const cube = add(new THREE.Group(), 0, 13.5, 0); add(box(6, 3.4, 5, lam('#10141f')), 0, 0, 0, cube); add(new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.9), new THREE.MeshBasicMaterial({ map: bannerTex(c) })), 0, 0, 2.52, cube);
  }
  return { group, nets, rims, hall: c.hall, flash };
}
function bannerTex(c: Court) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const g = cv.getContext('2d')!, d = lum(c.c1) > 0.55 ? c.c2 : c.c1; g.fillStyle = d; g.fillRect(0, 0, 512, 128); g.fillStyle = lum(d) > 0.55 ? '#111' : '#fff'; g.font = '900 64px "Hiragino Sans","Noto Sans JP",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.name, 256, 68, 480); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function netTex() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const g = cv.getContext('2d')!; g.strokeStyle = '#fff'; g.lineWidth = 5; const n = 10, w = 256 / n;
  for (let i = -2; i < n + 2; i++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(i * w, 0); for (let k = 1; k <= 4; k++) g.lineTo(i * w + (k % 2 ? s * w * 0.5 : 0), k * 24); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 4); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function disposeTree(o: THREE.Object3D) { o.traverse((c) => { const m = c as THREE.Mesh; m.geometry?.dispose(); for (const q of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) { (q as THREE.MeshBasicMaterial).map?.dispose(); q.dispose(); } }); }
