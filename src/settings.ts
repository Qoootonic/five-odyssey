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
  /** 選手の大きさ（カメラの近さ）。0=一番引き、1=一番寄り */
  zoom: number;
  /** オンライン対戦で直接つながず、いつも中継を使う */
  relayOnly: boolean;
  /** 自分用データがあるとき、本物の名前とエンブレムを出す */
  real: boolean;
}
export const DEFAULT_POS: Settings['pos'] = { stick: [0.15, 0.7], btns: [0.86, 0.66], dash: [0.69, 0.84], act: [0.86, 0.62] };
const KEY = 'five-odyssey:settings';
export const settings: Settings = { quality: 'auto', skill: 'normal', touch: 'puni', size: 1, opacity: 0.6, pos: structuredClone(DEFAULT_POS), vBgm: 0.6, vFx: 0.8, bankName: '', replay: true, dash: 'flick', zoom: 0.5, relayOnly: false, real: true };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* 初期値で続行 */ }
settings.pos = { ...structuredClone(DEFAULT_POS), ...settings.pos }; if (!['puni', 'pad', 'act'].includes(settings.touch)) settings.touch = 'puni';
if (typeof settings.zoom !== 'number' || !(settings.zoom >= 0 && settings.zoom <= 1)) settings.zoom = 0.5;
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 保存なしで続行 */ } }
