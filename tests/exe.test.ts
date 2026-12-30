import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { inflateRawSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { makeExe } from '../scripts/exe.ts';

it('Windows版は、土台の後ろにゲーム一式が付き、サービスワーカーと自分自身は入らない', () => {
  const d = mkdtempSync(`${tmpdir()}/exe-`);
  try {
    mkdirSync(`${d}/assets`); mkdirSync(`${d}/download`); const big = 'あ'.repeat(5000);
    for (const [f, s] of [['index.html', '<p>'], ['assets/a.js', big], ['sw.js', 'x'], ['download/FiveOdyssey.exe', '古い']]) writeFileSync(`${d}/${f}`, s);
    makeExe(d, 'windows/FiveOdyssey-base.exe');
    const base = readFileSync('windows/FiveOdyssey-base.exe'), z = readFileSync(`${d}/download/FiveOdyssey.exe`).subarray(base.length), e = z.length - 22, got: Record<string, string> = {};
    expect(base.subarray(0, 2).toString()).toBe('MZ'); expect(z.readUInt32LE(e)).toBe(0x06054b50);
    for (let i = 0, p = z.readUInt32LE(e + 16); i < z.readUInt16LE(e + 10); i++) {
      const n = z.readUInt16LE(p + 28), at = z.readUInt32LE(p + 42), size = z.readUInt32LE(p + 20);
      got[z.subarray(p + 46, p + 46 + n).toString()] = inflateRawSync(z.subarray(at + 30 + n, at + 30 + n + size)).toString(); p += 46 + n;
    }
    expect(JSON.parse(readFileSync(`${d}/download/version.json`, 'utf8')).sha256).toBe(createHash('sha256').update(readFileSync(`${d}/download/FiveOdyssey.exe`)).digest('hex'));
    expect(got).toEqual({ 'index.html': '<p>', 'assets/a.js': big });
  } finally { rmSync(d, { recursive: true }); }
});
