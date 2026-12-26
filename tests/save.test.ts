import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import * as K from '../src/modes/club.ts';
import { loadClub, packSaves, putSaves, readSaves, saveClub } from '../src/save.ts';

const box = new Map<string, string>(); let limit = 1e9;
beforeEach(() => { box.clear(); limit = 1e9; vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { if ([...box].reduce((n, [q, x]) => n + (q === k ? 0 : x.length), v.length) > limit) throw new Error('full'); box.set(k, v); }, removeItem: (k: string) => void box.delete(k) }); });
const club = (seed: number) => { const c = K.newClub({ me: TEAMS[seed].id, n: 8, min: 3, seed }); K.startSeason(c, 2); K.autoGame(c); return c; };
describe('記録の控え', () => {
  it('書き出して戻すと同じになる', () => { expect(packSaves()).toBeNull(); const a = club(3); saveClub(a); const s = packSaves()!; saveClub(club(5)); const b = readSaves(s)!; expect(b.list.map((x) => x.k)).toEqual(['club']); expect(putSaves(b)).toBe(true); expect(loadClub()).toEqual(JSON.parse(JSON.stringify(a))); });
  it('違うファイルと壊れたファイルは断る', () => { saveClub(club(3)); const s = packSaves()!; for (const x of ['', '{}', 'あ', s.slice(0, -40), s.replace('five-odyssey-save', 'x'), s.replace('"trust":', '"tr":')]) expect(readSaves(x)).toBeNull(); });
  it('書き込めなければ、元の記録が残る', () => { const a = club(3); saveClub(a); const s = packSaves()!, other = club(5); box.clear(); saveClub(other); const was = new Map(box), b = readSaves(s)!; b.list[0].mid = { data: 'x'.repeat(5000) }; limit = [...was.values()][0].length + 3000; expect(putSaves(b)).toBe(false); expect(new Map(box)).toEqual(was); });
});
