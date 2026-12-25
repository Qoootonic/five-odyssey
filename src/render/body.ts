import * as THREE from 'three';
import type { PlayerData } from '../sim/types.ts';
import type { Kit } from '../ui/kit.ts';
import { HAIR, buildHair, hairMaterial } from './hair.ts';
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
  // 口と鼻のまわりは、軽くした面だと形が崩れるので、元の細かい面を使う
  const face = (i: number, m: number) => reg[i] === 0 && pos[i * 3 + 2] > 0.09 - m && Math.abs(pos[i * 3]) < 0.045 + m && pos[i * 3 + 1] > 1.79 - m && pos[i * 3 + 1] < 1.875 + m, l0 = new Uint16Array(join(part.lod0, 3).buffer), fine: number[] = [];
  for (let i = 0; i < l0.length; i += 3) if (![0, 1, 2].every((k) => face(l0[i + k], 0))) fine.push(l0[i], l0[i + 1], l0[i + 2]); for (let i = 0; i < full.length; i += 3) if ([0, 1, 2].every((k) => face(full[i + k], 0.006))) fine.push(full[i], full[i + 1], full[i + 2]);
  shared.lod = [new THREE.BufferAttribute(Uint16Array.from(fine), 1), new THREE.BufferAttribute(new Uint16Array(join(part.lod1, 3).buffer), 1)];
  shared.rg = new THREE.BufferAttribute(Float32Array.from(reg), 1); shared.si = new THREE.BufferAttribute(part.si.slice(), 4); shared.sw = new THREE.BufferAttribute(part.sw.slice(), 4, true); shared.bp = new THREE.BufferAttribute(pos, 3);
}
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
export interface Look { w: number[]; skin: THREE.Color; hair: THREE.Color; style: number; beard: number; band: number; sleeve: number; knee: number; sock: string; shoe: string; sole: string;
  /** 体つき（-2とても細い〜2とても筋肉質、3どっしり）、ひげの形、顔の形の数値、眉と唇の濃さ、目の色 */ build: number; bt: number; f: Face; brow: number; lip: number; iris: number; seed: number }
/** 顔の作り。0が平均で、-1〜1 */
export interface Face { nw: number; np: number; jaw: number; fw: number; chin: number; top: number; ear: number; brow: number; cheek: number; mouth: number; eye: number; lips: number; head: number }
const TONES = [['#eec3a2', '#e6b591'], ['#dfa981', '#d39b72'], ['#ad7650', '#9c6843'], ['#7d5238', '#6e4730'], ['#563725', '#4a2f20']];
/** 見た目。髪型・ひげ・輪郭・体つきはチームデータの look、顔の細かい作りは名前から決める。同じ名前ならいつも同じ顔になる */
export function lookOf(p: PlayerData): Look {
  const nm = p.key ?? p.name, h = hash(nm), r = (k: number) => ((hash(`${nm}${k}`) % 1000) / 1000), sg = (k: number) => (r(k) + r(k + 40)) - 1, s = p.skin, w = [0, 0, 0, 0, 0, 0, 0, 0, 0], jp = s <= 1 && /[一-龥]/.test(nm);
  const [style, beard, band, face, build, bt] = p.look ?? [1, 0, 0, 0, 0, 0];
  if (jp) w[1] = 0.8 + r(1) * 0.3; else if (s >= 3) w[0] = 0.8 + r(1) * 0.35; else if (s === 2) { w[0] = 0.35 + r(1) * 0.4; w[1] = r(20) * 0.25; }
  [w[2], w[3], w[4]] = ({ '-2': [0, 1.15, 0], '-1': [0.25, 0.75, 0], 0: [0.6, 0.35, 0.05], 1: [1.05, 0.25, 0.1], 2: [1.45, 0, 0.3], 3: [0.75, 0, 0.95] } as Record<string, number[]>)[build] ?? [0.6, 0.35, 0.05];
  w[5] = face === 1 ? 1 : face === 2 ? 0 : face === 3 ? 0.15 : r(5) * 0.6; w[6] = face === 2 ? 1 : face === 1 ? 0 : (1 - r(5)) * 0.5; w[7] = r(6) * (s >= 3 ? 0.9 : 0.5); w[8] = r(7) * 1.5 - 0.6;
  const f: Face = { nw: sg(21) + (s >= 3 ? 0.35 : 0), np: sg(22) - (jp ? 0.3 : 0), jaw: sg(23) * 0.8 + (face === 1 ? 0.7 : face === 2 ? -0.6 : 0), fw: sg(24) * 0.7 + (face === 3 ? 0.9 : face === 2 ? -0.8 : 0) + (build === 3 ? 0.35 : build === -2 ? -0.35 : 0), chin: sg(25) + (face === 2 ? 0.5 : face === 3 ? -0.5 : 0), top: sg(26), ear: sg(27) + r(28) * 0.5, brow: sg(29), cheek: sg(30) * 0.7 + (build === 3 ? 0.8 : build < 0 ? -0.7 : 0), mouth: sg(31), eye: sg(32), lips: sg(33) + (s >= 3 ? 0.35 : -0.15), head: (194 - p.cm) * 0.0032 + sg(34) * 0.015 };
  const skin = new THREE.Color(TONES[s][0]).lerp(new THREE.Color(TONES[s][1]), r(35) * 1.3), hsl = { h: 0, s: 0, l: 0 }; skin.getHSL(hsl); skin.setHSL(hsl.h + sg(36) * 0.008, hsl.s * (1 + sg(37) * 0.12), hsl.l * (1 + sg(38) * 0.07));
  return { w, skin, hair: new THREE.Color(s >= 2 || jp ? ['#15110f', '#1a1412', '#2a1d16', '#15110f'][p.hair % 4] : ['#2c1e15', '#4a321f', '#6b4a2c', '#1d1613', '#9a7748', '#3a281b'][p.hair]), style, beard, band, bt, build, f, brow: r(39) , lip: f.lips, iris: s <= 1 && !jp ? Math.floor(r(41) * 4) : 0, seed: h, sleeve: r(11) < 0.2 ? [1, 1, 3, 2][h % 4] : 0, knee: r(12) < 0.25 ? 1 + (h % 3) : 0, sock: r(13) < 0.55 ? '#f4f4f4' : '#1c1f27', shoe: ['#f3f3f3', '#e8452f', '#191d26', '#f3f3f3', '#2f62e0', '#f4c62a', '#12a37a', '#191d26'][(h >> 4) % 8], sole: ['#ffffff', '#ffffff', '#e8e2d0', '#1a1a1a'][(h >> 7) % 4] };
}
const FLAT: Face = { nw: 0, np: 0, jaw: 0, fw: 0, chin: 0, top: 0, ear: 0, brow: 0, cheek: 0, mouth: 0, eye: 0, lips: 0, head: 0 };
export const REF_LOOK = (i: number): Look => ({ w: [i % 2 ? 1 : 0, 0, 0.1, 0.2, 0.15, 0, 0.3, 0.2, 0], skin: new THREE.Color(TONES[i % 2 ? 3 : 0][0]), hair: new THREE.Color(i % 2 ? '#15110f' : '#3a3634'), style: i % 2 ? 1 : 2, beard: 0, band: 0, bt: 0, build: 0, f: FLAT, brow: 0.5, lip: 0, iris: 0, seed: i + 7, sleeve: 0, knee: 0, sock: '#111318', shoe: '#0c0d10', sole: '#0c0d10' });

const VERT = `attribute vec3 bp; attribute float rg; varying vec3 vB; varying float vG;`;
const FRAG = `varying vec3 vB; varying float vG; uniform vec3 uSkin, uHair, uShirt, uShorts, uTrim, uPat, uSock, uShoe, uSole; uniform float uP, uBeard, uBand, uSleeve, uKnee, uStyle, uRef, uFade, uThin, uBt, uBrow, uLip, uIris, uMus; uniform sampler2D uAtlas; uniform vec2 uCell;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
float hairline(vec3 b){ float z = b.z, y = b.y; float l = z > .10 ? 1.951 : z > .062 ? mix(1.905, 1.951, smoothstep(.062, .10, z)) : z > .035 ? 1.885 : mix(1.835, 1.90, smoothstep(-.075, .03, z)); return y - l - .012 * smoothstep(.02, .06, abs(b.x)) * step(.09, z) - uThin * smoothstep(.05, .13, z) * .035; }
// ひげの生える所。形ごとに範囲を変える
float beardMask(vec3 b){ float ax = abs(b.x), lip = length(vec2(b.x / .0265, (b.y - 1.8190) / .0122)); float jaw = smoothstep(1.845, 1.826, b.y - max(0., ax - .03) * .8) * smoothstep(1.762, 1.785, b.y) * smoothstep(-.005, .03, b.z) * smoothstep(.98, 1.16, lip); float mous = smoothstep(.034, .027, ax) * smoothstep(1.830, 1.834, b.y) * smoothstep(1.0, 1.25, lip) * smoothstep(1.847, 1.840, b.y) * step(.1, b.z); float gt = smoothstep(.036, .027, ax);
  if (uBt > 1.5 && uBt < 2.5) jaw *= gt; else if (uBt > 2.5 && uBt < 3.5) { jaw = 0.; } else if (uBt > 3.5 && uBt < 4.5) jaw *= smoothstep(1.812, 1.80, b.y - max(0., ax - .035) * 1.3); return max(jaw, mous); }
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
  float d = length(vec2(ax - .0318, b.y - 1.8945)); vec3 ic = uIris < .5 ? vec3(.15, .075, .035) : uIris < 1.5 ? vec3(.22, .2, .09) : uIris < 2.5 ? vec3(.16, .27, .36) : vec3(.24, .13, .06); col = vec3(.74, .70, .67) * (1. - .45 * smoothstep(1.8955, 1.9015, b.y)) * (1. - .25 * smoothstep(.007, .013, abs(ax - .0318))); if (d < .0066) col = mix(ic * 1.5, ic * .35, smoothstep(.0028, .0066, d)); if (d < .0030) col = vec3(.008); if (length(vec2(ax - .0300, b.y - 1.8970)) < .0011) col = vec3(.95); gRough = .12;
} else if (G == 4) {
  float e = hairline(b) + (ns(b.xz * 260. + b.y * 90.) - .5) * .012; bool bnd = uBand > .5 && b.y > 1.93 && b.y < 1.965; if (!bnd && (uStyle < .5 || e < 0.)) discard; col = uHair * (.72 + .5 * ns(vec2(b.x * 520., b.z * 120. + b.y * 70.))); if (uFade > .5) col = mix(uSkin * .55, col, smoothstep(.0, .062, e + .03 * step(b.z, .0)) * .75 + .25); gRough = .74;
  if (uStyle > 6.5 && uStyle < 7.5) { float g = abs(fract(b.x * 62. + .5) - .5) * 2.; col = mix(uSkin * .5, col, smoothstep(.12, .4, g)); col *= .75 + .4 * smoothstep(.3, .7, abs(fract((b.z - b.y) * 95. + step(.5, fract(b.x * 31.)) * .5) - .5) * 2.); }
  if (uBand > .5 && b.y > 1.93 && b.y < 1.965) { col = uTrim; }
} else {
  col = uSkin; float t = ns(b.xy * 34. + b.z * 21.); col *= .95 + .1 * t;
  if (b.y > 1.75) {
    vec3 f = b; float eye = length(vec2((ax - .032) / .021, (b.y - 1.8955) / .0105)); if (b.z > .08) col = mix(col, uSkin * .62, .5 * smoothstep(1.5, .85, eye));
    float cr = abs(b.y - 1.9035 - .003 * smoothstep(.02, .035, ax) + max(0., ax - .038) * .35); if (b.z > .08 && ax > .016 && ax < .05) col *= 1. - .3 * smoothstep(.0022, .0004, cr); float br = abs(b.y - 1.9125 + .002 * smoothstep(.03, .012, ax) + max(0., ax - .042) * .28); if (b.z > .08 && ax > .013 && ax < .056) col = mix(col, uHair, .82 * smoothstep(.0034 + uBrow * .0028, .0012 + uBrow * .0012, br) * (.75 + .25 * ns(b.xy * 900.)));
    float lip = length(vec2(b.x / .0265, (b.y - 1.8190) / (.0112 + uLip * .0022))); if (b.z > .1) { vec3 lc = uSkin * vec3(.72, .47, .47); if (b.y < 1.8226) lc *= .82; col = mix(col, lc, .78 * smoothstep(1.12, .8, lip)); gRough = mix(gRough, .8, smoothstep(1.1, .9, lip)); col *= 1. - .16 * smoothstep(.0045, .0, abs(b.y - 1.8045)) * smoothstep(.024, .008, ax); if (abs(b.y - 1.8226) < .0010 && ax < .024) col *= .45; }
    float ch = smoothstep(.055, .03, length(vec2(ax - .048, b.y - 1.855))) * step(.06, b.z); col = mix(col, col * vec3(1.06, .9, .88), ch * .5);
    col = mix(col, uHair * .8 + uSkin * .16, min(.92, uBeard * 1.05) * beardMask(b) * (.5 + .5 * ns(b.xy * 800. + b.z * 420.)));
    // 鼻の穴、鼻から口の横のしわ、あごの下、耳の中の陰
    if (b.z > .12) { col *= 1. - .62 * smoothstep(.0052, .0022, length(vec2(ax - .0085, (b.y - 1.8455) * 1.5))); col *= 1. - .13 * smoothstep(.0042, .0, abs(ax - .021 - (1.852 - b.y) * .42)) * smoothstep(1.812, 1.826, b.y) * smoothstep(1.856, 1.846, b.y); col *= 1. - .16 * smoothstep(.006, .0, abs(b.y - 1.8065)) * smoothstep(.02, .0, ax); }
    col *= 1. - .22 * smoothstep(1.79, 1.765, b.y) * smoothstep(.13, .08, b.z); if (ax > .079 && b.z < .05 && b.z > .0) col *= .78 + .22 * smoothstep(.0, .012, length(vec2(b.y - 1.882, (b.z - .025) * .8)));
    float e = hairline(b); col = mix(col, uHair, (uStyle < .5 ? .32 : .9) * smoothstep(-.004, .006, e + (ns(b.xy * 300. + b.z * 200.) - .5) * .008) * step(b.z, .19));
    if (uBand > .5 && b.y > 1.93 && b.y < 1.965) { col = uTrim; }
  }
  // 鎖骨、肩と腕の筋の境目、ひざ、すねの陰影
  float mu = .35 + .65 * uMus; if (b.y > 1.5 && b.y < 1.72 && b.z > .0) col *= 1. - .16 * smoothstep(.011, .0, abs(b.y - 1.664 - (ax - .02) * .10)) * smoothstep(.02, .05, ax) * smoothstep(.17, .12, ax);
  if (ax > .22 && ax < .42 && b.y > 1.36) { float al = (ax - .227) * .65 + (1.631 - b.y) * .75; col *= 1. - .17 * mu * smoothstep(.013, .0, abs(al - .092 - b.z * .5)); col *= 1. - .10 * mu * smoothstep(.02, .0, abs(b.z - .024 + .004)) * smoothstep(.09, .13, al) * smoothstep(.27, .2, al); }
  if (b.y > .5 && b.y < .66 && ax > .04) { float kn = length(vec2((ax - .135) / .036, (b.y - .585) / .042)); col *= 1. - .14 * smoothstep(.22, .0, abs(kn - 1.05)) * step(.0, b.z); }
  gRough = .40 + .16 * ns(b.xy * 160. + b.z * 130.); if (b.y > 1.85 && b.z > .13 && ax < .03) gRough -= .06;
  if (b.y < .33 && ax > .1 && b.y > .0) { if (b.y < .235 || uRef > .5) { col = uSock * (.93 + .07 * step(.5, fract(b.y * 160.))); gRough = .9; } }
  if (uKnee > .5 && ax > .08 && b.y > .53 && b.y < .68 && (uKnee > 1.5 || b.x > 0.) && ax < .4) { col = uKnee > 2.5 ? uTrim : vec3(.05, .055, .07); gRough = .85; }
  if (uSleeve > .5 && ax > .30 && b.y > 1.0 && (uSleeve > 2.5 ? b.x > 0. : b.x < 0.) && ax < .555 && b.y < 1.62) { col = abs(uSleeve - 2.) < .4 ? mix(uTrim, vec3(.93), .35) : vec3(.05, .055, .07); gRough = .85; }
  if (uRef > .5 && ax > .15 && b.y > 1.42 && ax < .36) { col = uShirt; gRough = .85; } if (uRef > .5 && b.y < 1.1 && ax < .34) { col = uShorts; gRough = .85; }
}
diffuseColor.rgb = col;`;
const FOLD = `
if (gFold > 0.) { vec3 q = vB; float a = ns(vec2(atan(q.x, q.z) * 5. + q.y * 3., q.y * 5.)), c = ns(vec2(atan(q.x, q.z) * 5. + q.y * 3. + .35, q.y * 5.)), d = ns(vec2(atan(q.x, q.z) * 5. + q.y * 3., q.y * 5. + .35)); normal = normalize(normal + (vec3(a - c, d - a, 0.)) * gFold * 1.5); }`;
export interface Rig { mesh: THREE.SkinnedMesh; bones: THREE.Bone[]; /** この選手の関節の場所 */ j: THREE.Vector3[]; bind: THREE.Quaternion[]; h: number; geo: THREE.BufferGeometry; u: Record<string, { value: unknown }>; key: string; /** 毛束。頭の骨について動く */ hair: THREE.Mesh; lod: 0 | 1 }
export function makeRig(atlas: THREE.Texture): Rig {
  const u: Rig['u'] = {}; for (const k of ['uSkin', 'uHair', 'uShirt', 'uShorts', 'uTrim', 'uPat', 'uSock', 'uShoe', 'uSole']) u[k] = { value: new THREE.Color() }; for (const k of ['uP', 'uBeard', 'uBand', 'uSleeve', 'uKnee', 'uStyle', 'uRef', 'uFade', 'uThin', 'uBt', 'uBrow', 'uLip', 'uIris', 'uMus']) u[k] = { value: 0 }; u.uAtlas = { value: atlas }; u.uCell = { value: new THREE.Vector2() };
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
  const hair = new THREE.Mesh(new THREE.BufferGeometry(), hairMaterial(u.uHair as { value: THREE.Color })); hair.frustumCulled = false; hair.matrixAutoUpdate = false; hair.receiveShadow = true; mesh.add(hair);
  return { mesh, bones, j: [], bind: [], h: 2, geo, u, key: '', hair, lod: 0 };
}
export function setLod(r: Rig, l: 0 | 1) { r.geo.setIndex(shared.lod[l]); r.lod = l; thinHair(r); }
const thinHair = (r: Rig) => r.hair.geometry.setDrawRange(0, r.lod ? r.hair.geometry.userData.low ?? Infinity : Infinity);
/** 毛束を、頭の骨の動きに合わせる */
export function wear(r: Rig) { r.hair.matrix.multiplyMatrices(r.bones[BN.head].matrixWorld, r.mesh.skeleton.boneInverses[BN.head]); r.hair.matrixWorldNeedsUpdate = true; }
const G = (v: number, s: number) => Math.exp(-(v * v) / (s * s)), SS = THREE.MathUtils.smoothstep;
/** 顔の作りと筋肉の付き方。元の形の場所（b）から、ずらす量を決める */
function sculpt(P: Float32Array, n: number, L: Look, J: THREE.Vector3) {
  const f = L.f, hs = 1 + f.head, mus = { '-2': -0.9, '-1': -0.45, 0: 0, 1: 0.6, 2: 1.15, 3: 0.35 }[String(L.build)] ?? 0;
  for (let i = 0; i < n; i++) {
    const q = i * 3, x = pos[q], y = pos[q + 1], z = pos[q + 2], ax = Math.abs(x), sx = x < 0 ? -1 : 1, g = reg[i];
    if (g !== 1 && g !== 2 && y > 1.74) {
      let dx = 0, dy = 0, dz = 0;
      if (z > 0.11) {
        const wing = G(y - 1.851, 0.013) * SS(z, 0.135, 0.16) * SS(ax, 0.034, 0.016); dx += x * wing * 0.42 * f.nw; dy += -0.003 * G(x, 0.016) * G(y - 1.85, 0.012) * f.top; // 小鼻、鼻先
        dz += 0.0085 * f.np * G(x, 0.013) * G(y - 1.866, 0.024) * SS(z, 0.13, 0.17);
        const mo = SS(z, 0.112, 0.15); dz += 0.0026 * f.lips * G(x, 0.024) * G(y - 1.819, 0.013) * mo; dx += x * 0.12 * f.mouth * G(y - 1.82, 0.02) * mo;
      }
      if (z > 0.06) { dz += 0.0045 * f.brow * G(y - 1.912, 0.011) * SS(ax, 0.07, 0.03); dx += sx * 0.0022 * f.eye * G(ax - 0.034, 0.024) * G(y - 1.896, 0.02); }
      const ck = G(ax - 0.05, 0.026) * G(y - 1.843, 0.028) * SS(z, 0.03, 0.09); dx += sx * 0.0075 * f.cheek * ck; dz += 0.0045 * f.cheek * ck; const bone = G(ax - 0.058, 0.02) * G(y - 1.874, 0.012) * SS(z, 0.05, 0.1); dx += sx * 0.004 * -f.cheek * bone;
      dx += x * 0.15 * f.jaw * G(y - 1.803, 0.034) * SS(z, -0.01, 0.05); dx += x * 0.075 * f.fw * SS(y, 1.77, 1.84);
      dy -= 0.011 * f.chin * SS(y, 1.822, 1.775) * SS(z, 0.05, 0.1); dz += 0.004 * f.chin * G(y - 1.785, 0.014) * SS(z, 0.11, 0.15); dy += 0.010 * f.top * SS(y, 1.92, 2.0);
      if (ax > 0.076 && y > 1.845 && y < 1.93 && z < 0.06 && g === 0) dx += sx * 0.009 * f.ear * SS(ax, 0.076, 0.094);
      P[q] += dx; P[q + 1] += dy; P[q + 2] += dz;
    }
    if (g !== 1 && g !== 2 && hs !== 1) { const k = 1 + (hs - 1) * SS(y, 1.735, 1.8); P[q] = J.x + (P[q] - J.x) * k; P[q + 1] = J.y + (P[q + 1] - J.y) * k; P[q + 2] = J.z + (P[q + 2] - J.z) * k; }
    if (g === 0 && y < 1.7) { // 力こぶ、肩、前腕、ふくらはぎ、太もも。骨の軸から外へふくらませる
      let e = 0, cx = 0, cy = 0, cz = 0;
      if (ax > 0.2 && y > 1.2) { const u = ((ax - 0.227) * 0.194 + (1.631 - y) * 0.226) / 0.0887, uv = Math.max(0, Math.min(1, u)), up = u < 1; if (up) { cx = 0.227 + 0.194 * uv; cy = 1.631 - 0.226 * uv; cz = 0.025; } else { const v = Math.max(0, Math.min(1, ((ax - 0.421) * 0.149 + (1.405 - y) * 0.144 + (z - 0.026) * 0.212) / 0.0879)); cx = 0.421 + 0.149 * v; cy = 1.405 - 0.144 * v; cz = 0.026 + 0.212 * v; e = 0.12 * G(v - 0.22, 0.2) - 0.02; }
        if (up) e = 0.17 * G(u - 0.12, 0.17) + 0.2 * G(u - 0.58, 0.18) - 0.07 * G(u - 0.33, 0.06); cx *= sx; }
      else if (y < 0.55 && y > 0.14) { cx = sx * 0.15; cy = y; cz = -0.01; e = 0.15 * G(y - 0.41, 0.08) * (z < 0 ? 1.2 : 0.3); }
      else if (y >= 0.6 && y < 1) { cx = sx * 0.125; cy = y; cz = 0.01; e = 0.07 * G(y - 0.76, 0.11); }
      if (e) { e *= mus; P[q] += (x - cx) * e; P[q + 1] += (y - cy) * e; P[q + 2] += (z - cz) * e; }
    }
  }
}
const DOWN = new THREE.Vector3(0, -1, 0);
/** 体つきに合わせて形を作り直す */
export function dress(r: Rig, L: Look, k: Kit, cell: [number, number], ref: boolean) {
  const n = H.n, P = r.geo.attributes.position.array as Float32Array, N = r.geo.attributes.normal.array as Float32Array, s = 4 / H.scale; P.set(pos);
  L.w.forEach((w, m) => { if (!w) return; const o = m * n * 3, q = w * s; for (let i = 0; i < n * 3; i++) P[i] += morph[o + i] * q; });
  const jv = H.joints.map((j, i) => new THREE.Vector3(...(j as [number, number, number])).add(L.w.reduce((a, w, m) => a.addScaledVector(new THREE.Vector3(...(H.jm[m][i] as [number, number, number])), w), new THREE.Vector3())));
  sculpt(P, n, L, jv[BN.neck]); let lo = 9, hi = 0; for (let i = 0; i < n; i++) if (reg[i] === 2) lo = Math.min(lo, P[i * 3 + 1]); else if (reg[i] === 0) hi = Math.max(hi, P[i * 3 + 1]); for (let i = 0; i < n; i++) P[i * 3 + 1] -= lo; for (const j of jv) j.y -= lo;
  const calc = () => { N.fill(0); for (let i = 0; i < full.length; i += 3) { const a = full[i] * 3, b = full[i + 1] * 3, c = full[i + 2] * 3, x1 = P[b] - P[a], y1 = P[b + 1] - P[a + 1], z1 = P[b + 2] - P[a + 2], x2 = P[c] - P[a], y2 = P[c + 1] - P[a + 1], z2 = P[c + 2] - P[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } } for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } };
  calc();
  const hs = HAIR[L.style] ?? HAIR[1]; // 髪の土台の厚み
  if (hs.core || L.band) { for (let i = 0; i < n; i++) if (reg[i] === 4) { const q = i * 3, x = pos[q], y = pos[q + 1], z = pos[q + 2], up = SS(y, 1.87, 1.96);  let d = 0.0022 + hs.core * (hs.fade ? 0.12 + 0.88 * up : 0.35 + 0.65 * up); const f = Math.sin(x * 190) * Math.sin(z * 170 + 1) * Math.sin(y * 150); if (L.style === 3) d *= 1 + f * 0.12; if (L.style === 4) d = 0.003 + 0.036 * SS(y, 1.93, 1.975) * (1 - 0.5 * SS(y, 1.985, 2.02)); if (L.band && y > 1.925 && y < 1.97) d = Math.max(d, 0.009); P[q] += N[q] * d; P[q + 1] += N[q + 1] * d; P[q + 2] += N[q + 2] * d; } calc(); }
  r.hair.visible = buildHair(r.hair.geometry, L.style, L.seed, pos, P, N, reg, full, { type: L.bt, len: L.beard < 0.35 ? 0 : L.bt === 6 ? 0.026 : 0.0015 + (L.beard - 0.3) * 0.008, thick: 0.5 + 0.5 * L.beard }, L.band > 0); thinHair(r); r.hair.castShadow = [5, 9, 11, 16].includes(L.style); // 短い髪の影は、髪の土台だけで足りる
  r.geo.attributes.position.needsUpdate = r.geo.attributes.normal.needsUpdate = true; r.j = jv; r.h = hi - lo;
  // 骨の初めの向き。手足の骨は -y が先を向く
  const q0 = () => new THREE.Quaternion(), bd = Array.from({ length: 19 }, q0), dir = (a: number, b: number) => jv[b].clone().sub(jv[a]).normalize();
  for (const [up, fa, ha, tip] of [[6, 7, 8, 19], [10, 11, 12, 20]]) { const a = dir(up, fa), b = dir(fa, ha), c = dir(ha, tip); bd[up].setFromUnitVectors(DOWN, a); bd[fa].setFromUnitVectors(a, b).multiply(bd[up]); bd[ha].setFromUnitVectors(b, c).multiply(bd[fa]); }
  for (const t of [13, 16]) { const a = dir(t, t + 1), b = dir(t + 1, t + 2); bd[t].setFromUnitVectors(DOWN, a); bd[t + 1].setFromUnitVectors(a, b).multiply(bd[t]); }
  r.bind = bd; const one = new THREE.Vector3(1, 1, 1); r.mesh.skeleton.boneInverses.forEach((m, i) => m.compose(jv[i], bd[i], one).invert());
  const c = (k2: string, v: THREE.Color | string) => (r.u[k2].value as THREE.Color).set(v as string);
  c('uSkin', L.skin); c('uHair', L.hair); c('uShirt', k.shirt); c('uShorts', k.shorts); c('uTrim', k.trim); c('uPat', k.pat); c('uSock', L.sock); c('uShoe', L.shoe); c('uSole', L.sole);
  r.u.uP.value = k.pattern; r.u.uBeard.value = L.beard; r.u.uBand.value = L.band; r.u.uSleeve.value = L.sleeve; r.u.uKnee.value = L.knee; r.u.uStyle.value = L.style; r.u.uFade.value = hs.fade ? 1 : 0; r.u.uThin.value = L.style === 14 ? 1 : 0; r.u.uBt.value = L.bt; r.u.uBrow.value = L.brow; r.u.uLip.value = L.lip; r.u.uIris.value = L.iris; r.u.uMus.value = Math.max(0, Math.min(1, L.build === 3 ? 0.2 : L.build / 2 + 0.3)); r.u.uRef.value = ref ? 1 : 0; (r.u.uCell.value as THREE.Vector2).set(...cell);
}
