/** 端末ごとの設定。保存できない環境では、その場限りで動く */
export type Quality = 'auto' | 'low' | 'mid' | 'high';
/** なぞり／4ボタン／アクションボタン（押す・すべらせる・はじく） */
export type TouchMode = 'puni' | 'pad' | 'act';
export type SkillId = 'easy' | 'normal' | 'hard';
export type GroupId = 'stick' | 'btns' | 'dash' | 'act';
export interface Settings {
  quality: Quality;
  skill: SkillId;
  touch: TouchMode;
  size: number; // 0.7〜1.4
  opacity: number; // 0.2〜1
  /** 画面の幅・高さに対する中心の位置 */
  pos: Record<GroupId, [number, number]>;
  /** 音量 0〜1 */
  vBgm: number;
  vFx: number;
  /** 読み込んだサウンドフォントの名前。空なら内蔵の音 */
  bankName: string;
  replay: boolean;
  /** スティックでのダッシュ：指をはじく／動いている間ずっと／大きく倒したときだけ */
  dash: 'flick' | 'always' | 'far';
  /** 選手の大きさ（カメラの近さ）。0=一番引き、1=一番寄り。画面には10倍した数を出す */
  zoom: number; /** 大きさの目盛りの版。2から、5が前の10と同じ大きさ */ zoomV: number;
  /** 選手交代を自動にするか、自分で決めるか */
  subs: 'auto' | 'self';
  /** オンライン対戦で直接つながず、いつも中継を使う */
  relayOnly: boolean;
  /** 自分用データがあるとき、本物の名前とエンブレムを出す */
  real: boolean;
  /** 合言葉を入れて、試合時間を選べるようにした */
  longer: boolean;
}
export const DEFAULT_POS: Settings['pos'] = { stick: [0.15, 0.7], btns: [0.86, 0.66], dash: [0.69, 0.84], act: [0.86, 0.62] };
const KEY = 'five-odyssey:settings';
export const settings: Settings = { quality: 'auto', skill: 'normal', touch: 'puni', size: 1, opacity: 0.6, pos: structuredClone(DEFAULT_POS), vBgm: 0.6, vFx: 0.8, bankName: '', replay: true, dash: 'flick', zoom: 0.5, zoomV: 2, subs: 'auto', relayOnly: false, real: true, longer: false };
settings.zoomV = 1; try { const raw = localStorage.getItem(KEY); if (raw) Object.assign(settings, JSON.parse(raw)); } catch { /* 初期値で続行 */ }
settings.pos = { ...structuredClone(DEFAULT_POS), ...settings.pos }; if (!['puni', 'pad', 'act'].includes(settings.touch)) settings.touch = 'puni';
if (typeof settings.zoom !== 'number' || !(settings.zoom >= 0 && settings.zoom <= 1)) settings.zoom = 0.5;
// 前の目盛りで大きさを自分で変えていた人は、同じ見え方の数に直す（前の10 → 5）。初期の5のままなら、新しい5にする
if (settings.zoomV !== 2) { if (settings.zoom !== 0.5) settings.zoom = Math.round(settings.zoom * 5) / 10; settings.zoomV = 2; }
/** 試合時間（1クォーターの分数）を選ぶための合言葉。遊びのしかけなので、隠していない */
export const isTimeWord = (s: string) => s.normalize('NFKC').trim().toLowerCase() === 'five';
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 保存なしで続行 */ } }
