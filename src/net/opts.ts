import type { RuleId } from '../sim/rules.ts';
import type { TeamData, TeamId } from '../sim/types.ts';
import { autoKits } from '../ui/kit.ts';

/** 部屋を作った側が決める、試合の条件。court はどちらのホームコートか（0=部屋を作った側） */
export interface NetOpts { min: number; rule: RuleId; court: TeamId }
const pickOf = <T,>(v: unknown, l: readonly T[], d: T): T => (l.includes(v as T) ? (v as T) : d);
export const MINS = [1, 3, 5, 10, 12], RULES: RuleId[] = ['NBA', 'FIBA'];

/** 相手から届いた条件を、使える値だけにする */
export const cleanOpts = (o: Partial<Record<keyof NetOpts, unknown>> | null | undefined): NetOpts => ({ min: pickOf(o?.min, MINS, 1), rule: pickOf(o?.rule, RULES, 'NBA'), court: pickOf(o?.court, [0, 1] as const, 0) });
/** 混ざった対戦のときだけルールを選べる */
export const ruleOf = (a: TeamData, b: TeamData, o: NetOpts): RuleId => ((a.league === 'NBA') !== (b.league === 'NBA') ? o.rule : a.league === 'NBA' ? 'NBA' : 'FIBA');
/** ホームの側を優先して、色の離れたユニフォームを選ぶ */
export function netKits(a: TeamData, b: TeamData, court: TeamId): [0 | 1, 0 | 1] { if (!court) return autoKits(a, b); const [y, x] = autoKits(b, a); return [x, y]; }
