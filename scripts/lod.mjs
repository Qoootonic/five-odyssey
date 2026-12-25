// 体のデータに軽量版の面を付けて、1つの圧縮ファイルにまとめる： node scripts/lod.mjs <body.py の書き出し先> <meshoptimizer の場所>
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const [, , D, M] = process.argv, { MeshoptSimplifier: S } = await import(`${M}/index.js`); await S.ready;
const h = JSON.parse(readFileSync(`${D}/head.json`)), rd = (f) => readFileSync(`${D}/${f}.bin`), buf = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const p = new Int16Array(buf(rd('pos'))), idx = new Uint32Array(buf(rd('idx'))), P = Float32Array.from(p, (x) => x / h.scale), lods = [];
for (const keep of [[0.62, 0.8, 1, 1, 1, 0.5], [0.25, 0.4, 0.45, 0.45, 0.4, 0.2]]) { const out = []; let o = 0; h.tris.forEach((n, i) => { const s = idx.slice(o, o + n * 3); o += n * 3; const [r] = S.simplify(s, P, 3, Math.floor((n * keep[i])) * 3, 0.05, i === 0 ? [] : []); out.push(...r); }); lods.push(Uint16Array.from(out)); }
const split = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = b.length / 2, o = new Uint8Array(b.length); for (let i = 0; i < n; i++) { o[i] = b[i * 2]; o[n + i] = b[i * 2 + 1]; } return o; }; // 上位と下位を分けると、よく縮む
const delta = (a, w) => { const o = new Int16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = i < w ? a[i] : a[i] - a[i - w]; return o; };
const mo = new Int16Array(buf(rd('morph'))).map((x) => Math.round(x / 4)); // 0.5mm刻み
const full = Uint16Array.from(idx), parts = { pos: split(delta(p, 3)), morph: split(delta(mo, 3)), si: rd('si'), sw: rd('sw'), reg: rd('reg'), full: split(delta(full, 3)), lod0: split(delta(lods[0], 3)), lod1: split(delta(lods[1], 3)) };
h.parts = Object.entries(parts).map(([k, v]) => [k, v.length]); const j = Buffer.from(JSON.stringify(h)), l = Buffer.alloc(4); l.writeUInt32LE(j.length);
const z = gzipSync(Buffer.concat([l, j, ...Object.values(parts).map((v) => Buffer.from(v))]), { level: 9 }); writeFileSync('src/render/assets/body.bin', z);
console.log('KB', (z.length / 1024) | 0, 'tris', full.length / 3, lods.map((x) => x.length / 3));
