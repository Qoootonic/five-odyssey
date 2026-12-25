import type { League, TeamData } from '../sim/types.ts';
import teamsJson from './teams.json' with { type: 'json' };
export const TEAMS = teamsJson as unknown as TeamData[];
export const LEAGUES: [League, string][] = [['NBA', 'NBA'], ['PREMIER', 'B.PREMIER'], ['ONE', 'B.ONE'], ['NEXT', 'B.NEXT']];
export const findTeam = (id: unknown) => TEAMS.find((t) => t.id === id) ?? null;
