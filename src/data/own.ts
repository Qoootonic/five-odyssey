import type { TeamData } from '../sim/types.ts';
/**
 * 自分用データ。本物のチーム名・選手名と、NBAのエンブレム。
 * 中身はこのプログラムに入れず、持ち主が設定画面から読み込んだ端末の中だけに置く。オンライン対戦では使わない。
 */
export interface OwnTeam { name: string; short: string; code: string; /** data: の画像 */ logo?: string; /** 似た名前 → 本物の名前 */ players: Record<string, string> }
export interface OwnData { teams: Record<string, OwnTeam> }
export const OWN_FORMAT = 'five-odyssey-own-1';
const text = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const LOGO = /^data:image\/(svg\+xml|png|webp);base64,[A-Za-z0-9+/]+=*$/;
/** 読み込んだ中身を確かめる。使えないときは null */
export function parseOwn(json: string, base: TeamData[]): OwnData | null {
  let d: { format?: unknown; teams?: Record<string, Partial<OwnTeam>> }; try { d = JSON.parse(json); } catch { return null; }
  if (!d || d.format !== OWN_FORMAT || typeof d.teams !== 'object' || !d.teams) return null;
  const teams: Record<string, OwnTeam> = {};
  for (const t of base) {
    const o = Object.hasOwn(d.teams, t.id) ? d.teams[t.id] : null; if (!o || !text(o.name, 40) || !text(o.short, 24) || !text(o.code, 4)) continue;
    const players: Record<string, string> = {}; for (const p of t.players) { const n = o.players && Object.hasOwn(o.players, p.name) ? o.players[p.name] : null; if (text(n, 48)) players[p.name] = n!; }
    // エンブレムはNBAだけ
    teams[t.id] = { name: o.name!, short: o.short!, code: o.code!, players, ...(t.league === 'NBA' && typeof o.logo === 'string' && o.logo.length < 600_000 && LOGO.test(o.logo) ? { logo: o.logo } : {}) };
  }
  return Object.keys(teams).length ? { teams } : null;
}
/** 表示だけを本物にした名簿。能力や見た目は元のまま。元の名簿は変えない */
export const applyOwn = (base: TeamData[], d: OwnData): TeamData[] => base.map((t) => {
  const o = d.teams[t.id]; if (!o) return t;
  return { ...t, name: o.name, short: o.short, code: o.code, key: t.code, ...(o.logo ? { logo: o.logo } : {}), players: t.players.map((p) => (o.players[p.name] ? { ...p, name: o.players[p.name], key: p.name } : p)) };
});
export const countOwn = (d: OwnData) => { const l = Object.values(d.teams); return { teams: l.length, players: l.reduce((s, t) => s + Object.keys(t.players).length, 0), logos: l.filter((t) => t.logo).length }; };
