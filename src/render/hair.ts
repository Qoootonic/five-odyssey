import * as THREE from 'three';

/**
 * 髪の毛。頭の皮（body.ts の髪の土台）の上に、毛束と、短い毛の層を立体で足す。
 * 座標は頭の骨が動く前の体と同じ（前が +z、上が +y、メートル）
 */
export const HAIR_NAMES = ['なし', '刈り上げ', '短髪', 'アフロ', '四角い髪', '大きな巻き毛', '横分け', '編み込み', 'ツイスト', '長いドレッド', 'お団子', '長髪', '上だけ巻き毛', '立てた髪', '薄い生え際', 'モヒカン', '前髪', '束ねたドレッド'] as const;
/** 土台の厚み、横を刈り上げるか、短い毛の層の長さ */
export const HAIR: { core: number; fade?: boolean; fuzz?: number }[] = [
  { core: 0 }, { core: 0.003, fade: true, fuzz: 0.004 }, { core: 0.007 }, { core: 0.036 }, { core: 0.006, fade: true }, { core: 0.012 }, { core: 0.007 }, { core: 0.007 }, { core: 0.006, fade: true }, { core: 0.009 },
  { core: 0.006 }, { core: 0.009 }, { core: 0.006, fade: true }, { core: 0.005, fade: true }, { core: 0.003, fuzz: 0.004 }, { core: 0.003, fade: true, fuzz: 0.003 }, { core: 0.008 }, { core: 0.006, fade: true },
];
/** 生え際からの高さ。正なら髪がある所。body.ts のシェーダーと同じ式 */
export function hairline(x: number, y: number, z: number, thin: boolean) {
  const ss = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp, l = z > 0.1 ? 1.951 : z > 0.062 ? mix(1.905, 1.951, ss(z, 0.062, 0.1)) : z > 0.035 ? 1.885 : mix(1.835, 1.9, ss(z, -0.075, 0.03));
  return y - l - (z > 0.09 ? 0.012 * ss(Math.abs(x), 0.02, 0.06) : 0) - (thin ? ss(z, 0.05, 0.13) * 0.035 : 0);
}
/** ひげの生える所の濃さ。body.ts のシェーダーと同じ式 */
export function beardMask(x: number, y: number, z: number, type: number) {
  const ss = THREE.MathUtils.smoothstep, ax = Math.abs(x), lip = Math.hypot(x / 0.0265, (y - 1.819) / 0.0122), gt = 1 - ss(ax, 0.027, 0.036);
  let jaw = (1 - ss(y - Math.max(0, ax - 0.03) * 0.8, 1.826, 1.845)) * ss(y, 1.762, 1.785) * ss(z, -0.005, 0.03) * ss(lip, 0.98, 1.16); const mous = z > 0.1 ? ss(y, 1.83, 1.834) * ss(lip, 1, 1.25) * (1 - ss(ax, 0.027, 0.034)) * (1 - ss(y, 1.84, 1.847)) : 0;
  if (type === 2) jaw *= gt; else if (type === 3) jaw = 0; else if (type === 4) jaw *= 1 - ss(y - Math.max(0, ax - 0.035) * 1.3, 1.8, 1.812); return Math.max(jaw, mous);
}
interface Locks { n: number; gap: number; len: number; w: number; seg: number; side: number; /** 立ち上がり、重さ、波の大きさと回数 */ lift: number; grav: number; curl: number; turns: number; top?: number; comb: (p: THREE.Vector3, o: THREE.Vector3) => void; only?: (x: number, y: number, z: number) => boolean; tip?: number }
const BUN = new THREE.Vector3(0, 1.985, -0.068), KNOT = new THREE.Vector3(0, 2.03, 0.02);
const LOCKS: Record<number, Locks> = {
  2: { n: 560, gap: 0.006, len: 0.036, w: 0.0052, seg: 4, side: 3, lift: 0.12, grav: 0.3, curl: 0.0008, turns: 0.4, comb: (p, o) => o.set(p.x * 3, p.y < 1.95 ? -0.8 : 0.05, p.z > 0.0 ? 0.9 : -0.4) },
  3: { n: 520, gap: 0.0068, len: 0.02, w: 0.0052, seg: 4, side: 3, lift: 1, grav: 0, curl: 0.0045, turns: 1.2, comb: (p, o) => o.set(p.x * 7, 0.2, (p.z - 0.05) * 5), tip: 0.7 },
  4: { n: 330, gap: 0.0068, len: 0.011, w: 0.0048, seg: 3, side: 3, lift: 1, grav: 0, curl: 0.003, turns: 1.1, top: 1.915, comb: (_, o) => o.set(0, 0.4, 0), tip: 0.7 },
  5: { n: 260, gap: 0.0125, len: 0.095, w: 0.0052, seg: 9, side: 3, lift: 1, grav: 0.42, curl: 0.0085, turns: 2.4, comb: (p, o) => o.set(p.x * 6, 0.25, (p.z - 0.05) * 5), tip: 0.5 },
  6: { n: 400, gap: 0.0075, len: 0.055, w: 0.0066, seg: 5, side: 3, lift: 0.2, grav: 0.42, curl: 0.0008, turns: 0.4, comb: (p, o) => o.set(p.y < 1.95 ? 0 : p.x > 0.032 ? 0.7 : -1.1, p.y < 1.95 ? -0.9 : 0.25, p.z > 0.08 ? 0.15 : -0.55) },
  8: { n: 190, gap: 0.0125, len: 0.036, w: 0.0062, seg: 4, side: 5, lift: 1, grav: 0.18, curl: 0.0022, turns: 1.4, top: 1.925, comb: (p, o) => o.set(p.x * 7, 0.3, (p.z - 0.05) * 5), tip: 0.75 },
  9: { n: 125, gap: 0.0165, len: 0.205, w: 0.0062, seg: 9, side: 5, lift: 0.75, grav: 0.55, curl: 0.0022, turns: 2, comb: (p, o) => o.set(p.x * 8, 0, p.z > 0.06 ? -0.35 : -0.7), tip: 0.75 },
  10: { n: 300, gap: 0.0085, len: 0, w: 0.0055, seg: 6, side: 3, lift: 0.3, grav: 0, curl: 0.0006, turns: 0.5, comb: (p, o) => o.copy(BUN).sub(p) },
  11: { n: 420, gap: 0.0075, len: 0.19, w: 0.0068, seg: 9, side: 3, lift: 0.2, grav: 0.6, curl: 0.0026, turns: 1.1, comb: (p, o) => o.set(p.x >= 0 ? 0.8 : -0.8, 0, p.z > 0.05 ? -0.75 : -0.5) },
  12: { n: 200, gap: 0.0115, len: 0.052, w: 0.0048, seg: 7, side: 3, lift: 1, grav: 0.22, curl: 0.0062, turns: 1.8, top: 1.94, comb: (p, o) => o.set(p.x * 6, 0.2, (p.z - 0.03) * 5), tip: 0.5 },
  13: { n: 300, gap: 0.0082, len: 0.05, w: 0.0074, seg: 5, side: 3, lift: 0.5, grav: 0.12, curl: 0.0014, turns: 0.4, top: 1.945, comb: (p, o) => o.set(p.x * 4, p.z > 0.07 ? 1.3 : 0.45, p.z > 0.1 ? 0.15 : -0.9), tip: 0.3 },
  15: { n: 100, gap: 0.0085, len: 0.042, w: 0.0052, seg: 6, side: 3, lift: 1, grav: 0, curl: 0.005, turns: 1.6, top: 1.9, only: (x) => Math.abs(x) < 0.03, comb: (_, o) => o.set(0, 0.6, 0), tip: 0.5 },
  16: { n: 430, gap: 0.0074, len: 0.066, w: 0.0066, seg: 6, side: 3, lift: 0.25, grav: 0.5, curl: 0.0008, turns: 0.4, comb: (p, o) => o.set(p.x * 9, p.y < 1.95 ? -0.8 : 0, (p.z - 0.04) * 9) },
  17: { n: 105, gap: 0.0145, len: 0.15, w: 0.0062, seg: 8, side: 5, lift: 0.25, grav: 0.3, curl: 0.0025, turns: 1.5, top: 1.925, comb: (p, o) => o.copy(KNOT).sub(p), tip: 0.8 },
};
const TAIL: Locks = { n: 26, gap: 0.01, len: 0.075, w: 0.0052, seg: 5, side: 5, lift: 0.4, grav: 0.7, curl: 0.0015, turns: 2, only: (_, y, z) => z < -0.015 && y < 1.875, comb: (_, o) => o.set(0, -0.6, -0.3), tip: 0.6 };
/** 毛の層を重ねる数 */
const SHELLS = 6;
/** idx は髪の土台の面、pos は元の形、P・N は選手に合わせた後の形と向き */
export function buildHair(g: THREE.BufferGeometry, style: number, seed: number, pos: Float32Array, P: Float32Array, N: Float32Array, reg: Uint8Array, idx: ArrayLike<number>, beard: { type: number; len: number; thick: number }, band = false) {
  const V: number[] = [], M: number[] = [], C: number[] = [], S: number[] = [], I: number[] = []; let s = seed || 1; const rnd = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; const t = Math.imul(s ^ (s >>> 13), 0x297a2d39); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  let roots0 = false; const thin = style === 14, h = HAIR[style] ?? HAIR[1], put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: number, l: number, a: number, b: number, d: number) => { V.push(x, y, z); M.push(nx, ny, nz); C.push(c); S.push(l, a, b, d); return V.length / 3 - 1; };
  if (beard.len > 0) { // ひげ。頬からあごの皮の上に、短い毛の層を重ねる
    const map = new Map<number, number>(), tri: number[] = [], mk = (i: number) => (reg[i] === 0 && pos[i * 3 + 1] > 1.755 && pos[i * 3 + 1] < 1.88 ? beardMask(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], beard.type) * beard.thick * (pos[i * 3 + 1] > 1.829 && Math.abs(pos[i * 3]) < 0.036 ? 0.62 : 1) : 0); for (let i = 0; i < idx.length; i += 3) if (mk(idx[i]) + mk(idx[i + 1]) + mk(idx[i + 2]) > 0.05) tri.push(idx[i], idx[i + 1], idx[i + 2]);
    for (let l = 1; l <= SHELLS; l++) { map.clear(); const f = l / SHELLS; for (const i of tri) { let v = map.get(i); if (v === undefined) { const k = i * 3, a = mk(i), e = beard.len * f * a * (0.35 + 0.65 * THREE.MathUtils.smoothstep(1.84 - pos[k + 1], 0, 0.045)); v = put(P[k] + N[k] * e, P[k + 1] + N[k + 1] * e - (beard.len > 0.012 ? e * 0.9 : 0), P[k + 2] + N[k + 2] * e, N[k], N[k + 1], N[k + 2], 0.55 + 0.45 * f, 1.02 - (1 - f * 0.85) * a, pos[k], pos[k + 1], pos[k + 2]); map.set(i, v); } I.push(v); } }
  }
  if (!h.core) roots0 = true;
  const roots: number[] = []; if (!roots0) for (let i = 0; i < reg.length; i++) if (reg[i] === 4 && hairline(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], thin) > 0.002) roots.push(i);
  for (let i = roots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [roots[i], roots[j]] = [roots[j], roots[i]]; }
  const o = new THREE.Vector3(), p = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3(), b0 = new THREE.Vector3();
  const strand = (L: Locks, i: number) => {
    const k = i * 3; b0.set(pos[k], pos[k + 1], pos[k + 2]); const dx = P[k] - pos[k], dy = P[k + 1] - pos[k + 1], dz = P[k + 2] - pos[k + 2]; n.set(N[k], N[k + 1], N[k + 2]); L.comb(b0, o); const goal = L.len ? L.len * (0.75 + rnd() * 0.5) : o.length() * 1.02; o.normalize(); d.copy(n).multiplyScalar(L.lift).addScaledVector(o, 0.8).normalize(); const mess = L.curl > 0.002 ? 0.35 : 0.2; d.x += (rnd() - 0.5) * mess; d.y += (rnd() - 0.5) * mess; d.z += (rnd() - 0.5) * mess;
    p.set(P[k], P[k + 1], P[k + 2]).addScaledVector(n, -0.001); const st = goal / L.seg, ph = rnd() * 6.28, tone = 0.78 + rnd() * 0.44, wd = L.w * (0.8 + rnd() * 0.45), first = V.length / 3, bun = style === 10 && L.len === 0, tie = style === 17;
    for (let a = 0; a <= L.seg; a++) {
      const f = a / L.seg;
      if (a) { if (bun || tie && f < 0.55) { q.copy(bun ? BUN : KNOT); q.x += dx; q.y += dy; q.z += dz; q.sub(p).normalize(); d.lerp(q, 0.55).normalize(); } else if (tie) { d.x += Math.sin(ph) * 0.5; d.z += Math.cos(ph) * 0.5; d.y -= L.grav; d.normalize(); } else { d.y -= L.grav; d.normalize(); } p.addScaledVector(d, st); // 頭と首の外へ押し出す
        const ex = (p.x - dx) / 0.089, ey = (p.y - dy - 1.905) / 0.116, ez = (p.z - dz - 0.062) / 0.127, r = Math.sqrt(ex * ex + ey * ey + ez * ez), pad = 1 + (h.core * 0.5 + wd) / 0.1; if (r < pad && r > 0.01 && p.y > 1.84 + dy) { const m = pad / r; p.set(dx + (p.x - dx) * m, 1.905 + dy + (p.y - dy - 1.905) * m, dz + 0.062 + (p.z - dz - 0.062) * m); }
        else if (p.y <= 1.84 + dy) { const X = p.x - dx, Z = p.z - dz - 0.02, R = Math.sqrt(X * X + Z * Z), lim = 0.088 + Math.max(0, 1.76 - (p.y - dy)) * 0.5; if (R < lim) { p.x = dx + (X / (R || 1)) * lim; p.z = dz + 0.02 + (Z / (R || 1)) * lim; } } }
      u.set(d.z, 0, -d.x); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize(); w.crossVectors(d, u).normalize(); const ca = ph + f * L.turns * 6.28, am = L.curl * Math.min(1, f * 2.5), cx = p.x + (u.x * Math.cos(ca) + w.x * Math.sin(ca)) * am, cy = p.y + (u.y * Math.cos(ca) + w.y * Math.sin(ca)) * am, cz = p.z + (u.z * Math.cos(ca) + w.z * Math.sin(ca)) * am, ra = wd * (1 - (1 - (L.tip ?? 0.15)) * f ** 1.6) * (a === L.seg ? 0.55 : 1);
      for (let c = 0; c < L.side; c++) { const t = (c / L.side) * 6.2832, X = u.x * Math.cos(t) + w.x * Math.sin(t), Y = u.y * Math.cos(t) + w.y * Math.sin(t), Z = u.z * Math.cos(t) + w.z * Math.sin(t); put(cx + X * ra, cy + Y * ra, cz + Z * ra, X * 0.75 + n.x * 0.5, Y * 0.75 + n.y * 0.5, Z * 0.75 + n.z * 0.5, tone * (0.5 + 0.5 * Math.min(1, f * 1.8)), -1, f * goal, t, 0); }
      if (a) for (let c = 0; c < L.side; c++) { const A = first + (a - 1) * L.side + c, B = first + (a - 1) * L.side + ((c + 1) % L.side); I.push(A, B, A + L.side, B, B + L.side, A + L.side); }
    }
    const e = V.length / 3 - L.side; for (let c = 1; c < L.side - 1; c++) I.push(e, e + c, e + c + 1);
  };
  const lay = (L: Locks) => { const at: number[] = [], g2 = L.gap * L.gap; for (const i of roots) { if (at.length >= L.n) break; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (y < (L.top ?? 0) || (band && y > 1.915 && y < 1.968) || (L.only && !L.only(x, y, z))) continue; if (at.some((j) => (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2 < g2)) continue; at.push(i); strand(L, i); } };
  const skin = I.length; if (LOCKS[style]) lay(LOCKS[style]); if (style === 7) lay(TAIL);
  const half = skin + Math.floor(((I.length - skin) * 0.5) / 3) * 3; // 軽い画質で描く分。毛束を半分にする
  if (style === 10) { // まとめた毛のかたまり
    const R = 0.031, A = 14, B = 9, f = V.length / 3, k = roots[0] * 3, dx = P[k] - pos[k], dy = P[k + 1] - pos[k + 1], dz = P[k + 2] - pos[k + 2]; for (let i = 0; i <= B; i++) for (let j = 0; j < A; j++) { const t = (i / B) * Math.PI, a = (j / A) * 6.2832, r = R * (1 + 0.09 * Math.sin(a * 5 + t * 7)), X = Math.sin(t) * Math.cos(a), Y = Math.cos(t), Z = Math.sin(t) * Math.sin(a); put(BUN.x + dx * 0 + X * r, BUN.y + dy + Y * r * 0.9 + 0.006, BUN.z + dz + Z * r - 0.012, X, Y, Z, 0.5 + 0.35 * Math.abs(Math.sin(a * 2.5 + t * 3.5)), -1, t * 0.03, a, 0); if (i) { const c = f + (i - 1) * A + j, e = f + (i - 1) * A + ((j + 1) % A); I.push(c, c + A, e, e, c + A, e + A); } }
  }
  if (h.fuzz) { // 外側から順に並べ、軽い画質では内側の層を省く
    const map = new Map<number, number>(), tri: number[] = []; const ok = (i: number) => reg[i] === 4 && hairline(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], thin) > -0.01; for (let i = 0; i < idx.length; i += 3) if (ok(idx[i]) && ok(idx[i + 1]) && ok(idx[i + 2])) tri.push(idx[i], idx[i + 1], idx[i + 2]);
    for (let l = 1; l <= SHELLS; l++) { map.clear(); const f = l / SHELLS; for (const i of tri) { let v = map.get(i); if (v === undefined) { const k = i * 3, up = h.fade ? THREE.MathUtils.smoothstep(pos[k + 1], 1.88, 1.96) * 0.8 + 0.2 : 1, e = h.fuzz * f * up; v = put(P[k] + N[k] * e, P[k + 1] + N[k + 1] * e, P[k + 2] + N[k + 2] * e, N[k], N[k + 1], N[k + 2], 0.6 + 0.5 * f, 1.02 - (1 - f * 0.9) * THREE.MathUtils.smoothstep(hairline(pos[k], pos[k + 1], pos[k + 2], thin), -0.004, 0.012), pos[k], pos[k + 1], pos[k + 2]); map.set(i, v); } I.push(v); } }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(C, 1)); g.setAttribute('fur', new THREE.Float32BufferAttribute(S, 4)); g.setIndex(I); g.userData.low = style === 10 ? I.length : half; return I.length > 0;
}
export function hairMaterial(color: { value: THREE.Color }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uHairC = color; s.uniforms.uThin = m.userData.thin ??= { value: 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tone; attribute vec4 fur; varying float vTone; varying vec4 vFur;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTone = tone; vFur = fur;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uHairC; varying float vTone; varying vec4 vFur;
float hh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`).replace('#include <map_fragment>', `
if (vFur.x > 0.) { vec3 c = vFur.yzw * 520.; float far = smoothstep(.6, 2.2, length(fwidth(c))), r = mix(hh(floor(c)), .55, far); if (r < vFur.x) discard; }
float fib = vFur.x > 0. ? 1. : .86 + .28 * hh(vec3(floor(vFur.z * 9.), floor(vFur.y * 60.), 1.)); diffuseColor.rgb = uHairC * vTone * fib;`)
      .replace('#include <opaque_fragment>', 'float rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.); outgoingLight += uHairC * rim * .5 + rim * .012;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'five-hair'; return m;
}
