import { TEAMS } from './data/teams.ts';
import { checkComp, nextGame, type Comp, type CompKind } from './modes/comp.ts';
import { freeze, thaw, type Match } from './sim/match.ts';
import type { TeamData } from './sim/types.ts';
/** 大会の保存。端末の中だけに置く。チームと選手は番号で持つので、名前の切り替えには左右されない */
const KEY = (k: CompKind) => `five-odyssey:${k}`, MID = (k: CompKind) => `five-odyssey:${k}:mid`;
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as unknown; } catch { return null; } };
export const loadComp = (k: CompKind) => checkComp(read(KEY(k)), k);
export function saveComp(c: Comp): boolean { try { localStorage.setItem(KEY(c.kind), JSON.stringify(c)); return true; } catch { return false; } }
export function dropComp(k: CompKind) { try { localStorage.removeItem(KEY(k)); localStorage.removeItem(MID(k)); } catch { /* 消せなくても続行 */ } }

/** 途中の試合を文字にする。名前とエンブレムは入れない */
export function packMatch(m: Match): string {
  const d = JSON.parse(freeze(m)); d.o.teams = m.o.teams.map((t) => [t.id, t.players.map((p) => p.key ?? p.name).join('|')]); for (const p of d.p) p.info = null; return JSON.stringify(d);
}
/** 途中の試合を戻す。名簿が変わっていたら null */
export function unpackMatch(s: string, roster: TeamData[]): Match | null {
  try {
    const d = JSON.parse(s), teams = (d.o.teams as [string, string][]).map(([id, names]) => { const t = roster.find((q) => q.id === id); return t && t.players.map((p) => p.key ?? p.name).join('|') === names ? t : null; });
    if (!teams[0] || !teams[1] || d.p.length !== 10 || d.phase === 'over') return null;
    d.o.teams = teams; for (const p of d.p) p.info = teams[p.team as 0 | 1]!.players[p.who]; if (d.p.some((p: { info: unknown }) => !p.info)) return null; const m = thaw(JSON.stringify(d)); m.o.teams = teams as [TeamData, TeamData]; return m;
  } catch { return null; }
}
/** どの試合の途中か。大会が先に進んでいたら使わない */
const mark = (c: Comp) => `${c.seed}/${c.phase}/${c.round}/${c.ko.length}/${c.ko.at(-1)?.reduce((s, t) => s + t.g.length, 0) ?? 0}`;
export function saveMid(c: Comp, m: Match): boolean { try { localStorage.setItem(MID(c.kind), JSON.stringify({ mark: mark(c), data: packMatch(m) })); return true; } catch { return false; } }
export function dropMid(k: CompKind) { try { localStorage.removeItem(MID(k)); } catch { /* 続行 */ } }
export function loadMid(c: Comp, roster: TeamData[] = TEAMS): Match | null {
  const x = read(MID(c.kind)) as { mark?: string; data?: string } | null, n = nextGame(c); if (!x || !n || x.mark !== mark(c) || typeof x.data !== 'string') return null;
  const m = unpackMatch(x.data, roster), ids = m?.o.teams.map((t) => t.id); return m && ids && ids[0] === c.me && ids.includes(n.home) && ids.includes(n.away) ? m : null;
}
