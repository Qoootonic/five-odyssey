import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams.ts';
import { Digest, REEL } from '../src/render/digest.ts';
import { Match } from '../src/sim/match.ts';

const nba = TEAMS.filter((t) => t.league === 'NBA'), make = (seed: number, minutes = 3) => new Match({ teams: [nba[seed % 30], nba[(seed * 7 + 3) % 30]], rules: 'NBA', minutes, humans: [true, false], skill: 'normal', seed });
const all = (m: Match) => { const d = new Digest(m); while (!d.run(50)); return d; };
describe('自動の試合のハイライト', () => {
  it('最後まで進み、名場面が時間の順に入り、得点とスタッツが合う', () => {
    for (const s of [1, 2, 4, 5]) {
      const d = all(make(s)), { m, clips } = d; expect(m.phase).toBe('over'); expect(m.score[0]).not.toBe(m.score[1]); for (const t of [0, 1]) expect(m.box[t].reduce((a, b) => a + b.pts, 0)).toBe(m.score[t]);
      expect(clips.length).toBeGreaterThan(0); expect(clips.length).toBeLessThanOrEqual(REEL); const at = clips.map((c) => c.m.q * 1e4 - c.m.clock); expect(at).toEqual([...at].sort((a, b) => a - b)); for (const c of clips) { expect(c.at).toBeGreaterThan(20); expect(c.f.length).toBeGreaterThan(c.at + 20); }
    }
  });
  it('途中からでも、それまでの得点を残して進む', () => { const m = make(8); for (let i = 0; i < 9000 && m.score[0] + m.score[1] < 5; i++) { m.step([null, null]); m.ev = []; } const s = [...m.score]; const d = all(m); expect(d.m.score[0]).toBeGreaterThanOrEqual(s[0]); expect(d.m.score[1]).toBeGreaterThanOrEqual(s[1]); });
});
