import type { Pad } from './pad.ts';
export type { Pad };
export type TeamId = 0 | 1;
export type League = 'NBA' | 'PREMIER' | 'ONE' | 'NEXT';
export type Pos = 'PG' | 'SG' | 'SF' | 'PF' | 'C';
/** 能力値の並び */
export const STATS = ['ins', 'mid', 'tri', 'ft', 'pas', 'hnd', 'def', 'stl', 'blk', 'reb', 'spd', 'jmp', 'sta'] as const;
export type Stat = (typeof STATS)[number];
export interface PlayerData { no: string; name: string; pos: Pos; cm: number; r: number[]; skin: number; hair: number; /** 髪型、ひげの濃さ、ヘアバンド、輪郭（1角ばる 2細長い 3丸い）、体つき（-2〜3）、ひげの形 */ look?: [number, number, number, number, number, number]; /** 表示を本物の名前にしているときの、元の名前。顔つきはこちらから決める */ key?: string }
export interface TeamData { id: string; league: League; conf: string; name: string; short: string; code: string; c1: string; c2: string; players: PlayerData[]; /** 表示を本物にしているときの、元の略字 */ key?: string; /** 自分用のエンブレム */ logo?: string }

export type St = 'run' | 'jumper' | 'layup' | 'dunk' | 'block' | 'pass' | 'steal' | 'move' | 'fake' | 'stagger' | 'fall' | 'ftshot' | 'hang' | 'cheer';
export interface Player {
  id: number; team: TeamId; /** 名簿の番号 */ who: number; info: PlayerData;
  x: number; z: number; y: number; vx: number; vz: number; vy: number; face: number; ox: number; oz: number; oy: number;
  st: St; t: number; dur: number; /** 動作の始まりと終わりの場所 */ ax: number; az: number; bx: number; bz: number;
  stamina: number; cool: number; /** 制限区域にいる秒数 */ lane: number; /** 動きの向き。ドリブル技など */ side: number;
  run: boolean; /** AI の行き先 */ tx: number; tz: number; dash: boolean; cut: number; think: number; react: number; drive: number;
  /** シュートの種類など */ aim: number; rolled: number;
}
export type BallSt = 'held' | 'pass' | 'shot' | 'loose' | 'net' | 'dead';
export interface Ball {
  st: BallSt; owner: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; ox: number; oy: number; oz: number;
  /** ドリブル中か、ドリブルを終えたか */ dribble: boolean; used: boolean; phase: number;
  from: number; to: number; t: number; dur: number; lob: boolean; tried: number;
  last: TeamId;
  shot: Shot | null;
  /** 直前のシュートがリングに触れたこぼれ球か */ reb: TeamId | -1;
}
export interface Shot { by: number; team: TeamId; pts: number; make: boolean; ft: boolean; kind: 'jumper' | 'layup' | 'dunk'; air: boolean; tx: number; ty: number; tz: number; foul: number; perfect: boolean; assist: number; board: boolean; buzzer: boolean; dist: number }
export interface Box { min: number; pts: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; or: number; dr: number; ast: number; stl: number; blk: number; to: number; pf: number; pm: number }
export type Phase = 'tip' | 'live' | 'dead' | 'inbound' | 'ft' | 'break' | 'over';
export type Restart =
  | { type: 'inbound'; team: TeamId; x: number; z: number; shot: number; run?: boolean; frontOk?: boolean }
  | { type: 'ft'; team: TeamId; shooter: number; n: number; then: Restart | null }
  | { type: 'jump'; x: number };
export type Ev =
  | { type: 'dribble' | 'pass' | 'catch' | 'squeak' | 'swish' | 'rim' | 'board' | 'dunk' | 'block' | 'whistle' | 'tipoff' | 'buzzer' | 'shotclock' | 'perfect'; v?: number }
  | { type: 'score'; team: TeamId; id: number; pts: number; kind: Shot['kind']; buzzer: boolean; ft: boolean; dist: number }
  | { type: 'sub'; team: TeamId; out: number; in: number }
  | { type: 'call'; title: string; note: string; team: TeamId | -1 };
export type SkillId = 'easy' | 'normal' | 'hard';
export interface Opts {
  teams: [TeamData, TeamData]; rules: RuleIdT; /** 1クォーターの分数 */ minutes: number; humans: [boolean, boolean]; skill: SkillId; seed: number;
  /** 着るユニフォーム。0=1st、1=2nd。見た目だけで、試合には影響しない */ kits?: [0 | 1, 0 | 1];
  /** 練習：人数を減らし、時計とルールの一部を止める */ practice?: { n: [number, number]; def: boolean };
}
type RuleIdT = 'NBA' | 'FIBA';
