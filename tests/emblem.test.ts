import { expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import { emblemOf, emblemSvg, hasArt } from '../src/ui/emblem.ts';

it('全チームに、ほかと違うエンブレムがある', () => {
  for (const t of TEAMS) expect(hasArt(emblemOf(t.id).art), t.id).toBe(true);
  const l = TEAMS.map((t) => emblemSvg(t)); expect(new Set(l.map((s) => s.replace(/<text.*<\/text>/, ''))).size).toBe(TEAMS.length); expect(l.join('')).not.toMatch(/NaN|undefined/);
  const nba = TEAMS.filter((t) => t.league === 'NBA').map((t) => emblemOf(t.id).art); expect(new Set(nba).size).toBe(30);
});
