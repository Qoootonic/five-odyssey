import * as THREE from 'three';
import type { PlayerData } from '../sim/types.ts';
import type { Kit } from '../ui/kit.ts';
import bodyUrl from './assets/body.bin?url';

/** 選手の体。MakeHuman（CC0）の人体から作った1つの形を、体つき・顔立ち・髪型を変えて使う */
export const BN = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, clav: 5, uarm: 6, farm: 7, hand: 8, thigh: 13, shin: 14, foot: 15 } as const;
interface Head { n: number; counts: number[]; tris: number[]; scale: number; morphs: string[]; joints: number[][]; jm: number[][][]; hem: number; height: number; parts: [string, number][] }
let H: Head, pos: Float32Array, morph: Int16Array, reg: Uint8Array, full: Uint16Array;
const shared: { bp?: THREE.BufferAttribute; rg?: THREE.BufferAttribute; si?: THREE.BufferAttribute; sw?: THREE.BufferAttribute; lod: THREE.BufferAttribute[] } = { lod: [] };
export async function loadBody() {
  if (shared.bp) return;
  let raw: ArrayBuffer; if (bodyUrl.startsWith('data:')) { const s = atob(bodyUrl.slice(bodyUrl.indexOf(',') + 1)), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); raw = o.buffer; } else { const r = await fetch(bodyUrl); if (!r.ok) throw new Error(`body ${r.status}`); raw = await r.arrayBuffer(); }
  const u = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), l = new DataView(u.buffer).getUint32(0, true);
  H = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + l))) as Head; let o = 4 + l; const part: Record<string, Uint8Array> = {}; for (const [k, n] of H.parts) { part[k] = u.subarray(o, o + n); o += n; }
  const join = (b: Uint8Array, w: number) => { const n = b.length / 2, a = new Int16Array(n); for (let i = 0; i < n; i++) a[i] = (b[i] | (b[n + i] << 8)) + (i < w ? 0 : a[i - w]); return a; };
  const p = join(part.pos, 3); pos = Float32Array.from(p, (x) => x / H.scale); morph = join(part.morph, 3); reg = part.reg.slice(); full = new Uint16Array(join(part.full, 3).buffer);
  shared.lod = [new THREE.BufferAttribute(new Uint16Array(join(part.lod0, 3).buffer), 1), new THREE.BufferAttribute(new Uint16Array(join(part.lod1, 3).buffer), 1)];
  shared.rg = new THREE.BufferAttribute(Float32Array.from(reg), 1); shared.si = new THREE.BufferAttribute(part.si.slice(), 4); shared.sw = new THREE.BufferAttribute(part.sw.slice(), 4, true); shared.bp = new THREE.BufferAttribute(pos, 3);
}
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
export interface Look { w: number[]; skin: THREE.Color; hair: THREE.Color; style: number; beard: number; band: number; sleeve: number; knee: number; sock: string; shoe: string; sole: string }
const TONES = [['#eec3a2', '#e6b591'], ['#dfa981', '#d39b72'], ['#ad7650', '#9c6843'], ['#7d5238', '#6e4730'], ['#563725', '#4a2f20']];
/** 見た目。look がある選手はその特徴、ない選手は名前から決める */
export function lookOf(p: PlayerData): Look {
  const h = hash(p.name), r = (k: number) => ((hash(`${p.name}${k}`) % 1000) / 1000), s = p.skin, w = [0, 0, 0, 0, 0, 0, 0, 0, 0], big = p.pos === 'C' || p.pos === 'PF';
  if (s <= 1 && p.r.length && /[一-龥]/.test(p.name)) w[1] = 1; else if (s >= 3) w[0] = 1; else if (s === 2) { w[0] = 0.5; w[1] = r(1) * 0.3; }
  w[2] = big ? 0.55 + r(2) * 0.45 : 0.3 + r(2) * 0.4; w[3] = big ? r(3) * 0.2 : 0.2 + r(3) * 0.5; w[4] = p.pos === 'C' ? 0.15 + r(4) * 0.5 : big ? r(4) * 0.3 : 0; w[5] = r(5) * 0.8; w[6] = (1 - r(5)) * 0.7; w[7] = r(6) * (s >= 3 ? 0.9 : 0.5); w[8] = r(7) * 1.4 - 0.5;
  const dark = s >= 3, style = dark ? [1, 1, 3, 0, 4, 5, 1, 3][h % 8] : w[1] === 1 ? [2, 2, 6, 6, 2, 1, 6, 2][h % 8] : [2, 6, 1, 2, 5, 6, 0, 2][h % 8];
  const k = p.look; if (k?.[3]) { w[5] = k[3] === 1 ? 0.95 : 0; w[6] = k[3] === 2 ? 0.95 : k[3] === 1 ? 0.1 : 0; if (k[3] === 3) { w[3] *= 0.3; w[4] = Math.max(w[4], 0.35); } }
  return { w, skin: new THREE.Color(TONES[s][h % 2]), hair: new THREE.Color(s >= 2 || w[1] === 1 ? ['#15110f', '#1a1412', '#2a1d16', '#15110f'][p.hair % 4] : ['#2c1e15', '#4a321f', '#6b4a2c', '#1d1613', '#8b6a3f', '#3a281b'][p.hair]), style: k ? k[0] : style, beard: k ? k[1] : w[1] === 1 ? (r(8) < 0.18 ? 0.45 : 0) : r(8) < 0.6 ? 0.35 + r(9) * 0.6 : 0, band: k ? k[2] : r(10) < 0.14 ? 1 : 0, sleeve: r(11) < 0.2 ? [1, 1, 3, 2][h % 4] : 0, knee: r(12) < 0.25 ? 1 + (h % 3) : 0, sock: r(13) < 0.55 ? '#f4f4f4' : '#1c1f27', shoe: ['#f3f3f3', '#e8452f', '#191d26', '#f3f3f3', '#2f62e0', '#f4c62a', '#12a37a', '#191d26'][(h >> 4) % 8], sole: ['#ffffff', '#ffffff', '#e8e2d0', '#1a1a1a'][(h >> 7) % 4] };
}
export const REF_LOOK = (i: number): Look => ({ w: [i % 2 ? 1 : 0, 0, 0.1, 0.2, 0.15, 0, 0.3, 0.2, 0], skin: new THREE.Color(TONES[i % 2 ? 3 : 0][0]), hair: new THREE.Color(i % 2 ? '#15110f' : '#3a3634'), style: 1, beard: 0, band: 0, sleeve: 0, knee: 0, sock: '#111318', shoe: '#0c0d10', sole: '#0c0d10' });
const HAIR = [0, 0.004, 0.013, 0.026, 0.02, 0.034, 0.016, 0.006, 0.02]; // なし・刈り上げ・短髪・アフロ・四角い髪・大きなくせ毛・横分け・編み込み・ツイスト

const VERT = `attribute vec3 bp; attribute float rg; varying vec3 vB; varying float vG;`;
const FRAG = `varying vec3 vB; varying float vG; uniform vec3 uSkin, uHair, uShirt, uShorts, uTrim, uPat, uSock, uShoe, uSole; uniform float uP, uBeard, uBand, uSleeve, uKnee, uStyle, uRef; uniform sampler2D uAtlas; uniform vec2 uCell;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
float hairline(vec3 b){ float z = b.z, y = b.y; float l = z > .10 ? 1.951 : z > .062 ? mix(1.905, 1.951, smoothstep(.062, .10, z)) : z > .035 ? 1.885 : mix(1.835, 1.90, smoothstep(-.075, .03, z)); return y - l - .012 * smoothstep(.02, .06, abs(b.x)) * step(.09, z); }
float gRough = .8; float gFold = 0.;`;
const PAINT = `
int G = int(vG + .5); vec3 b = vB; float ax = abs(b.x); vec3 col; if (G == 0 && uRef < .5 && b.y > 1.19 && ax < .262 && b.y < 1.74) { float n1 = length(vec2(b.x / .082, (b.y - 1.752) / (b.z > .012 ? .165 : .085))), a1 = length(vec2((ax - .262) / .083, (b.y - 1.60) / .175)); if (n1 > 1.1 && a1 > 1.08) discard; } float front = step(.012, b.z);
if (G == 1) {
  bool top = b.y > 1.115; float sh = 0.;
  if (top) {
    float nk = length(vec2(b.x / .082, (b.y - 1.752) / (front > .5 ? .165 : .085)));
    float ah = length(vec2((ax - .262) / .083, (b.y - 1.60) / .175));
    if (uRef < .5) { if (nk < 1. || ah < 1. || (ax > .262 && b.y > 1.45)) discard; }
    else if (length(vec2(b.x / .06, (b.y - 1.75) / .07)) < 1.) discard;
    float x = b.x, y = b.y, k = 0.; int P = int(uP + .5);
    if (P == 1) k = smoothstep(.128, .131, ax);
    else if (P == 2) k = smoothstep(.0052, .0036, abs(mod(x + .014, .028) - .014));
    else if (P == 3) k = step(1.345, y) * step(y, 1.475);
    else if (P == 4) k = step(abs(y - 1.4 - x * 1.1), .055);
    else if (P == 5) k = smoothstep(1.44, 1.13, y);
    else if (P == 6) k = step(1.545, y);
    else if (P == 7) k = step(ax, .062);
    else if (P == 8) k = step(abs(y - 1.36 - ax * .75), .036);
    else if (P == 9) k = step(0., x * (front > .5 ? 1. : 1.));
    if (uRef > .5) { col = mix(uShirt, uPat, smoothstep(.004, .002, abs(mod(x + .02, .04) - .02) - .004)); }
    else {
      col = mix(uShirt, uPat, k); if (nk < 1.17 || ah < 1.13) col = uTrim;
      vec2 q = vec2(front > .5 ? (x + .15) / .3 : (.15 - x) / .3, (y - 1.255) / .3); if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) { vec4 t = texture2D(uAtlas, (uCell + vec2(front > .5 ? 0. : 1., 0.) + clamp(q, .01, .99)) * vec2(.125, .25)); col = mix(col, t.rgb / max(t.a, .01), t.a); }
    }
    if (y < 1.15) { col *= .8 + .2 * smoothstep(1.115, 1.15, y); }
  } else {
    float hem = uRef > .5 ? .0 : .685 + .03 * smoothstep(.05, .0, abs(b.z - .02)) * step(.18, ax); if (b.y < hem) discard;
    col = uShorts; if (uRef < .5) { if (b.y > 1.075) col = uTrim; if (b.y < hem + .024) col = uTrim; float s = smoothstep(.052, .048, abs(b.z - .01 + (1.1 - b.y) * .02)) * step(.13, ax); col = mix(col, uTrim, s * step(uP, 4.5)); col = mix(col, uPat, s * step(4.5, uP)); }
  }
  gRough = .78; gFold = top ? .16 : .34;
} else if (G == 2) {
  col = b.y < .034 ? uSole : uShoe; float w = b.z - .02; if (b.y > .034 && b.y < .06 && abs(w) < .1) col = mix(uShoe, uSole, .7); if (b.y > .07 && w > .02 && w < .11 && abs(mod(w, .02) - .01) < .0032) col = mix(uSole, vec3(.5), .3); if (b.y > .034 && b.y < .038) col *= .55; if (b.y > .04 && b.y < .105 && w < .06 && w > -.05 && abs(w * .55 - (b.y - .07)) < .009) col = mix(uSole, uTrim, .7); if (w < -.045 && b.y > .05) col = mix(col, uTrim, .75); if (b.y > .118) col = mix(col, vec3(.06), .6); if (w > .14) col *= .92; gRough = .5;
} else if (G == 3) {
  float d = length(vec2(ax - .0318, b.y - 1.8945)); col = vec3(.86, .84, .82); if (d < .0063) col = mix(vec3(.10, .05, .03), vec3(.26, .15, .08), smoothstep(.0, .006, d)); if (d < .0028) col = vec3(.01); gRough = .15;
} else if (G == 4) {
  float e = hairline(b) + (ns(b.xz * 260. + b.y * 90.) - .5) * .012; bool bnd = uBand > .5 && b.y > 1.93 && b.y < 1.965; if (!bnd && (uStyle < .5 || e < 0.)) discard; col = uHair * (.75 + .5 * ns(vec2(b.x * 420., b.z * 90. + b.y * 60.))); gRough = .82;
  if (uStyle > 6.5 && uStyle < 7.5) { float g = abs(fract(b.x * 62. + .5) - .5) * 2.; col = mix(uSkin * .5, col, smoothstep(.12, .4, g)); col *= .75 + .4 * smoothstep(.3, .7, abs(fract((b.z - b.y) * 95. + step(.5, fract(b.x * 31.)) * .5) - .5) * 2.); }
  else if (uStyle > 7.5) { vec2 q = vec2(atan(b.x, b.z - .03) * 9., b.y * 62. + b.z * 24.), f = fract(q) - .5; col *= .45 + .95 * smoothstep(.62, .12, length(f)); }
  if (uBand > .5 && b.y > 1.93 && b.y < 1.965) { col = uTrim; }
} else {
  col = uSkin; float t = ns(b.xy * 34. + b.z * 21.); col *= .95 + .1 * t;
  if (b.y > 1.75) {
    vec3 f = b; float eye = length(vec2((ax - .032) / .021, (b.y - 1.8955) / .0105)); if (b.z > .08) col = mix(col, uSkin * .62, .5 * smoothstep(1.5, .85, eye));
    float br = abs(b.y - 1.9125 + .002 * smoothstep(.03, .012, ax) + max(0., ax - .042) * .28); if (b.z > .08 && ax > .013 && ax < .056) col = mix(col, uHair, .72 * smoothstep(.0042, .0015, br) * (.75 + .25 * ns(b.xy * 900.)));
    float lip = length(vec2(b.x / .0265, (b.y - 1.8190) / .0122)); if (b.z > .1) { vec3 lc = uSkin * vec3(.72, .47, .47); if (b.y < 1.8226) lc *= .82; col = mix(col, lc, .78 * smoothstep(1.12, .8, lip)); gRough = mix(gRough, .8, smoothstep(1.1, .9, lip)); col *= 1. - .16 * smoothstep(.0045, .0, abs(b.y - 1.8045)) * smoothstep(.024, .008, ax); if (abs(b.y - 1.8226) < .0010 && ax < .024) col *= .45; }
    float ch = smoothstep(.055, .03, length(vec2(ax - .048, b.y - 1.855))) * step(.06, b.z); col = mix(col, col * vec3(1.06, .9, .88), ch * .5);
    float jaw = smoothstep(1.843, 1.826, b.y - max(0., ax - .03) * .75) * smoothstep(1.765, 1.79, b.y) * smoothstep(.0, .035, b.z) * (1. - smoothstep(1.35, 1.1, lip)); float mous = smoothstep(.034, .028, ax) * step(1.831, b.y) * smoothstep(1.846, 1.840, b.y) * step(.1, b.z);
    col = mix(col, uHair * 1.15, uBeard * max(jaw, mous) * (.55 + .45 * ns(b.xy * 700. + b.z * 300.)));
    float e = hairline(b); col = mix(col, uHair, (uStyle < .5 ? .32 : .9) * smoothstep(-.004, .006, e + (ns(b.xy * 300. + b.z * 200.) - .5) * .008) * step(b.z, .19));
    if (uBand > .5 && b.y > 1.93 && b.y < 1.965) { col = uTrim; }
  }
  gRough = .46;
  if (b.y < .33 && ax > .1 && b.y > .0) { if (b.y < .235 || uRef > .5) { col = uSock * (.93 + .07 * step(.5, fract(b.y * 160.))); gRough = .9; } }
  if (uKnee > .5 && ax > .08 && b.y > .53 && b.y < .68 && (uKnee > 1.5 || b.x > 0.) && ax < .4) { col = uKnee > 2.5 ? uTrim : vec3(.05, .055, .07); gRough = .85; }
  if (uSleeve > .5 && ax > .30 && b.y > 1.0 && (uSleeve > 2.5 ? b.x > 0. : b.x < 0.) && ax < .555 && b.y < 1.62) { col = abs(uSleeve - 2.) < .4 ? mix(uTrim, vec3(.93), .35) : vec3(.05, .055, .07); gRough = .85; }
  if (uRef > .5 && ax > .15 && b.y > 1.42 && ax < .36) { col = uShirt; gRough = .85; } if (uRef > .5 && b.y < 1.1 && ax < .34) { col = uShorts; gRough = .85; }
}
diffuseColor.rgb = col;`;
const FOLD = `
if (gFold > 0.) { vec3 q = vB; float a = ns(vec2(atan(q.x, q.z) * 5. + q.y * 3., q.y * 5.)), c = ns(vec2(atan(q.x, q.z) * 5. + q.y * 3. + .35, q.y * 5.)), d = ns(vec2(atan(q.x, q.z) * 5. + q.y * 3., q.y * 5. + .35)); normal = normalize(normal + (vec3(a - c, d - a, 0.)) * gFold * 1.5); }`;
export interface Rig { mesh: THREE.SkinnedMesh; bones: THREE.Bone[]; /** この選手の関節の場所 */ j: THREE.Vector3[]; bind: THREE.Quaternion[]; h: number; geo: THREE.BufferGeometry; u: Record<string, { value: unknown }>; key: string }
export function makeRig(atlas: THREE.Texture): Rig {
  const u: Rig['u'] = {}; for (const k of ['uSkin', 'uHair', 'uShirt', 'uShorts', 'uTrim', 'uPat', 'uSock', 'uShoe', 'uSole']) u[k] = { value: new THREE.Color() }; for (const k of ['uP', 'uBeard', 'uBand', 'uSleeve', 'uKnee', 'uStyle', 'uRef']) u[k] = { value: 0 }; u.uAtlas = { value: atlas }; u.uCell = { value: new THREE.Vector2() };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = bp; vG = rg;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`).replace('#include <map_fragment>', PAINT).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FOLD}`)
      .replace('#include <opaque_fragment>', 'if (G == 0 || G == 4) { float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.); outgoingLight += diffuseColor.rgb * vec3(.32, .2, .16) * rim; }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'five-body';
  const geo = new THREE.BufferGeometry(), n = H.n; geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('bp', shared.bp!); geo.setAttribute('rg', shared.rg!); geo.setAttribute('skinIndex', shared.si!); geo.setAttribute('skinWeight', shared.sw!); geo.setIndex(shared.lod[0]);
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.bindMode = 'detached';
  const bones = Array.from({ length: 19 }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
  mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  // 影は、服で切り抜いた部分も含めて形のまま落とす
  return { mesh, bones, j: [], bind: [], h: 2, geo, u, key: '' };
}
export function setLod(r: Rig, l: 0 | 1) { r.geo.setIndex(shared.lod[l]); }
const DOWN = new THREE.Vector3(0, -1, 0);
/** 体つきに合わせて形を作り直す */
export function dress(r: Rig, L: Look, k: Kit, cell: [number, number], ref: boolean) {
  const n = H.n, P = r.geo.attributes.position.array as Float32Array, N = r.geo.attributes.normal.array as Float32Array, s = 4 / H.scale; P.set(pos);
  L.w.forEach((w, m) => { if (!w) return; const o = m * n * 3, q = w * s; for (let i = 0; i < n * 3; i++) P[i] += morph[o + i] * q; });
  const jv = H.joints.map((j, i) => new THREE.Vector3(...(j as [number, number, number])).add(L.w.reduce((a, w, m) => a.addScaledVector(new THREE.Vector3(...(H.jm[m][i] as [number, number, number])), w), new THREE.Vector3())));
  let lo = 9, hi = 0; for (let i = 0; i < n; i++) if (reg[i] === 2) lo = Math.min(lo, P[i * 3 + 1]); else if (reg[i] === 0) hi = Math.max(hi, P[i * 3 + 1]); for (let i = 0; i < n; i++) P[i * 3 + 1] -= lo; for (const j of jv) j.y -= lo;
  const calc = () => { N.fill(0); for (let i = 0; i < full.length; i += 3) { const a = full[i] * 3, b = full[i + 1] * 3, c = full[i + 2] * 3, x1 = P[b] - P[a], y1 = P[b + 1] - P[a + 1], z1 = P[b + 2] - P[a + 2], x2 = P[c] - P[a], y2 = P[c + 1] - P[a + 1], z2 = P[c + 2] - P[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } } for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } };
  calc();
  const len = HAIR[L.style] ?? 0; if (len || L.band) { for (let i = 0; i < n; i++) if (reg[i] === 4) { const q = i * 3, x = pos[q], y = pos[q + 1], z = pos[q + 2], up = THREE.MathUtils.smoothstep(y, 1.87, 1.96); let d = 0.0035 + len * (0.3 + 0.7 * up); const f = Math.sin(x * 190) * Math.sin(z * 170 + 1) * Math.sin(y * 150); if (L.style === 3 || L.style === 5) d *= 1 + f * 0.2; if (L.style === 4) d = 0.006 + 0.034 * THREE.MathUtils.smoothstep(y, 1.93, 1.99); if (L.style === 2) d *= 1 + f * 0.25; if (L.style === 6) d = 0.004 + 0.024 * THREE.MathUtils.smoothstep(y, 1.92, 1.985) * (1 + 0.35 * Math.sin(x * 60 + 0.8)) ; P[q] += N[q] * d; P[q + 1] += N[q + 1] * d; P[q + 2] += N[q + 2] * d; } calc(); }
  r.geo.attributes.position.needsUpdate = r.geo.attributes.normal.needsUpdate = true; r.j = jv; r.h = hi - lo;
  // 骨の初めの向き。手足の骨は -y が先を向く
  const q0 = () => new THREE.Quaternion(), bd = Array.from({ length: 19 }, q0), dir = (a: number, b: number) => jv[b].clone().sub(jv[a]).normalize();
  for (const [up, fa, ha, tip] of [[6, 7, 8, 19], [10, 11, 12, 20]]) { const a = dir(up, fa), b = dir(fa, ha), c = dir(ha, tip); bd[up].setFromUnitVectors(DOWN, a); bd[fa].setFromUnitVectors(a, b).multiply(bd[up]); bd[ha].setFromUnitVectors(b, c).multiply(bd[fa]); }
  for (const t of [13, 16]) { const a = dir(t, t + 1), b = dir(t + 1, t + 2); bd[t].setFromUnitVectors(DOWN, a); bd[t + 1].setFromUnitVectors(a, b).multiply(bd[t]); }
  r.bind = bd; const one = new THREE.Vector3(1, 1, 1); r.mesh.skeleton.boneInverses.forEach((m, i) => m.compose(jv[i], bd[i], one).invert());
  const c = (k2: string, v: THREE.Color | string) => (r.u[k2].value as THREE.Color).set(v as string);
  c('uSkin', L.skin); c('uHair', L.hair); c('uShirt', k.shirt); c('uShorts', k.shorts); c('uTrim', k.trim); c('uPat', k.pat); c('uSock', L.sock); c('uShoe', L.shoe); c('uSole', L.sole);
  r.u.uP.value = k.pattern; r.u.uBeard.value = L.beard; r.u.uBand.value = L.band; r.u.uSleeve.value = L.sleeve; r.u.uKnee.value = L.knee; r.u.uStyle.value = L.style; r.u.uRef.value = ref ? 1 : 0; (r.u.uCell.value as THREE.Vector2).set(...cell);
}
