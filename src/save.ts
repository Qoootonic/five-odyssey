import { TEAMS } from './data/teams.ts';
import { checkComp, nextGame, type Comp, type CompKind } from './modes/comp.ts';
import { checkClub, type Club } from './modes/club.ts';
import { freeze, thaw, type Match } from './sim/match.ts';
import type { TeamData } from './sim/types.ts';
/** 大会の保存。端末の中だけに置く。チームと選手は番号で持つので、名前の切り替えには左右されない */
export type Slot = CompKind | 'club';
const KEY = (k: Slot) => `five-odyssey:${k}`, MID = (k: Slot) => `five-odyssey:${k}:mid`;
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as unknown; } catch { return null; } };
export const loadComp = (k: CompKind) => checkComp(read(KEY(k)), k);
export function saveComp(c: Comp): boolean { try { localStorage.setItem(KEY(c.kind), JSON.stringify(c)); return true; } catch { return false; } }
export const loadClub = () => checkClub(read(KEY('club')));
export function saveClub(c: Club): boolean { try { localStorage.setItem(KEY('club'), JSON.stringify(c)); return true; } catch { return false; } }
export function dropComp(k: Slot) { try { localStorage.removeItem(KEY(k)); localStorage.removeItem(MID(k)); } catch { /* 消せなくても続行 */ } }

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
export function saveMid(c: Comp, m: Match, k: Slot = c.kind): boolean { try { localStorage.setItem(MID(k), JSON.stringify({ mark: mark(c), data: packMatch(m) })); return true; } catch { return false; } }
export function dropMid(k: Slot) { try { localStorage.removeItem(MID(k)); } catch { /* 続行 */ } }
export function loadMid(c: Comp, roster: TeamData[] = TEAMS, k: Slot = c.kind): Match | null {
  const x = read(MID(k)) as { mark?: string; data?: string } | null, n = nextGame(c); if (!x || !n || x.mark !== mark(c) || typeof x.data !== 'string') return null;
  const m = unpackMatch(x.data, roster), ids = m?.o.teams.map((t) => t.id); return m && ids && ids[0] === c.me && ids.includes(n.home) && ids.includes(n.away) ? m : null;
}

// ───────── 控え
const SLOTS: Slot[] = ['cup', 'league', 'club'], SIGN = 'five-odyssey-save';
/** 控えのファイルの中身。本物の名前とエンブレムは入らない。記録が1つもなければ null */
export function packSaves(): string | null {
  const s: Record<string, unknown> = {}; for (const k of SLOTS) { const v = k === 'club' ? loadClub() : loadComp(k); if (v) s[k] = { v, mid: read(MID(k)) }; }
  return Object.keys(s).length ? JSON.stringify({ kind: SIGN, v: 1, at: new Date().toISOString().slice(0, 10), s }) : null;
}
export interface Backup { at: string; list: { k: Slot; v: Comp | Club; mid: unknown }[] }
/** 控えを読む。形が違うものは入れない */
export function readSaves(text: string): Backup | null {
  try {
    const d = JSON.parse(text.replace(/^\uFEFF/, '')); if (d?.kind !== SIGN || d.v !== 1) return null;
    const list = SLOTS.flatMap((k) => { const x = d.s?.[k], v = x && (k === 'club' ? checkClub(x.v) : checkComp(x.v, k)); return v ? [{ k, v, mid: x.mid ?? null }] : []; }); return list.length ? { at: String(d.at ?? '').slice(0, 10), list } : null;
  } catch { return null; }
}
/** 控えの記録に入れ替える。控えにないものは、そのまま残す。途中で書けなくなったら元に戻す */
export function putSaves(b: Backup): boolean {
  const old = b.list.flatMap(({ k }) => [KEY(k), MID(k)]).map((k) => { try { return [k, localStorage.getItem(k)] as const; } catch { return [k, null] as const; } });
  try { for (const { k, v, mid } of b.list) { localStorage.setItem(KEY(k), JSON.stringify(v)); if (mid) localStorage.setItem(MID(k), JSON.stringify(mid)); else localStorage.removeItem(MID(k)); } return true; }
  catch { try { for (const [k] of old) localStorage.removeItem(k); for (const [k, v] of old) if (v !== null) localStorage.setItem(k, v); } catch { /* 戻せるだけ戻す */ } return false; }
}
