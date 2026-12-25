import { describe, expect, it } from 'vitest';
import teamsJson from '../src/data/teams.json';
import type { TeamData } from '../src/sim/types.ts';
import { HAIR } from '../src/render/hair.ts';
import { autoKits, contrast, kitsFor } from '../src/ui/kit.ts';
const T = teamsJson as unknown as TeamData[];
describe('チームのデータ', () => {
  it('NBA 30、Bリーグ 55。各チーム9人以上で、能力は13項目', () => { expect(T.filter((t) => t.league === 'NBA')).toHaveLength(30); expect(T).toHaveLength(85); expect(new Set(T.map((t) => t.id)).size).toBe(85); for (const t of T) { expect(t.players.length).toBeGreaterThanOrEqual(9); expect(new Set(t.players.map((p) => p.name)).size).toBe(t.players.length); for (const p of t.players) { expect(p.r).toHaveLength(13); expect(p.name).toBeTruthy(); } } });
});
describe('ユニフォーム', () => {
  it('どの対戦でも、自動で見分けのつく色の組み合わせになる', () => { const bad: string[] = []; for (const a of T) for (const b of T) if (a !== b) { const [i, j] = autoKits(a, b); if (contrast(kitsFor(a)[i], kitsFor(b)[j]) < 0.75) bad.push(`${a.code}-${b.code}`); } expect(bad).toEqual([]); });
  it('色が離れていれば、両方とも1st', () => { const f = (id: string) => T.find((t) => t.id === id)!; expect(autoKits(f('chiba'), f('ryukyu'))).toEqual([0, 0]); });
  it('同じチームに、肌・髪型・体つき・ひげがすべて同じ選手がいない。値はすべて使える範囲', () => {
    for (const t of T) {
      const seen = new Set<string>();
      for (const p of t.players) { const [st, be, ba, fa, bu, bt] = p.look!; expect(HAIR[st], `${t.name} ${p.name}`).toBeDefined(); expect(be >= 0 && be <= 1 && [0, 1].includes(ba) && fa >= 0 && fa <= 3 && bu >= -2 && bu <= 3 && bt >= 0 && bt <= 6).toBe(true); const k = [p.skin, st, bu, bt].join(); expect(seen.has(k), `${t.name} ${p.name}`).toBe(false); seen.add(k); }
      expect(new Set(t.players.map((p) => p.look![0])).size, t.name).toBeGreaterThanOrEqual(5);
    }
  });
});
