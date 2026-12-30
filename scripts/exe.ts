import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';

/** 名前と中身から zip を作る。日付は入れないので、同じ中身なら必ず同じになる */
export function zip(files: [string, Uint8Array][]): Buffer {
  const parts: Buffer[] = [], dir: Buffer[] = []; let at = 0, size = 0;
  for (const [name, raw] of files) {
    const n = Buffer.from(name), z = deflateRawSync(raw, { level: 9 }), h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc32(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); h.copy(d, 6, 4, 28); d.writeUInt32LE(at, 42);
    parts.push(h, n, z); dir.push(d, n); at += 30 + n.length + z.length; size += 46 + n.length;
  }
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(size, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...dir, e]);
}
/** Windows 版を作る。土台の EXE（windows/main.go から作る）の後ろに、できたゲーム一式を付ける */
export function makeExe(dist: string, base: string) {
  if (!existsSync(base)) throw new Error(`${base} がありません`);
  const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').slice(dist.length + 1)).filter((f) => f !== 'sw.js' && !f.startsWith('download/')).sort();
  mkdirSync(`${dist}/download`, { recursive: true });
  const exe = Buffer.concat([readFileSync(base), zip(files.map((f) => [f, readFileSync(`${dist}/${f}`)]))]);
  writeFileSync(`${dist}/download/FiveOdyssey.exe`, exe);
  writeFileSync(`${dist}/download/version.json`, JSON.stringify({ sha256: createHash('sha256').update(exe).digest('hex') })); // EXE が自分と比べて、新しければ取り込む
}
