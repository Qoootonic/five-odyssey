import type { TeamData } from '../sim/types.ts';
import { lum } from './color.ts';
import { colorGap, mix } from './kit.ts';
/**
 * このゲームのために描いたエンブレム。使うのはチームの色と、名前から思い浮かぶ題材だけ。
 * 本物のロゴの絵、構図、文字は使わない。
 */
/** 図形。[パス, 色, 線の太さ（なければ塗り）]。m=主役 s=差し色 b=地の色。大文字は左右対称にもう1つ描く */
type Shape = [d: string, ink: 'm' | 's' | 'b' | 'M' | 'S' | 'B', w?: number];
const n = (v: number) => +v.toFixed(1), P = Math.PI;
const poly = (l: [number, number][]) => `M${l.map((p) => p.map(n).join(' ')).join('L')}Z`;
const circ = (x: number, y: number, r: number) => `M${n(x - r)} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const star = (k: number, r: number, R: number, x = 0, y = 0, a = -P / 2) => poly(Array.from({ length: k * 2 }, (_, i) => { const q = a + (i * P) / k, v = i % 2 ? r : R; return [x + Math.cos(q) * v, y + Math.sin(q) * v]; }));
const ell = (a: number, b: number, deg = 0, x = 0, y = 0) => { const c = Math.cos((deg * P) / 180) * a, s = Math.sin((deg * P) / 180) * a; return `M${n(x - c)} ${n(y - s)}A${a} ${b} ${deg} 1 0 ${n(x + c)} ${n(y + s)}A${a} ${b} ${deg} 1 0 ${n(x - c)} ${n(y - s)}Z`; };
const hex = (x: number, y: number, r: number) => poly([0, 1, 2, 3, 4, 5].map((i) => [x + r * Math.sin((i * P) / 3), y + r * Math.cos((i * P) / 3)]));
const ray = (a: number, r: number, R: number, x = 0, y = 0) => { const q = ((a - 90) * P) / 180; return `M${n(x + Math.cos(q) * r)} ${n(y + Math.sin(q) * r)}L${n(x + Math.cos(q) * R)} ${n(y + Math.sin(q) * R)}`; };
const at = (a: number, r: number, x = 0, y = 0): [number, number] => { const q = ((a - 90) * P) / 180; return [x + Math.cos(q) * r, y + Math.sin(q) * r]; };
/** 中心を0として、上下左右およそ30の大きさで描く */
const ART: Record<string, Shape[]> = {
  wings: [['M3 -4C10 -22 22 -26 31 -24C30 -16 26 -11 20 -9C24 -9 27 -8 28 -6C25 1 19 3 14 3C17 4 19 5 20 7C15 13 8 13 3 11Z', 'M'], ['M0 -20 6 -2 0 24 -6 -2Z', 's']],
  feather: [['M-16 25C-24 0 -6 -26 22 -30C26 -6 12 14 -7 20L-13 30Z', 'm'], ['M-12 23C-5 3 4 -10 16 -23', 'b', 2.6], ['M-6 9 9 7M0 -3 15 -6', 'b', 2]],
  knot: [[ell(29, 12, 45), 'm', 5], [ell(29, 12, -45), 'm', 5], [circ(0, 0, 16), 's', 4.5]],
  hoop: [['M-25 -27H25V6H-25Z', 'm', 4.5], ['M-9 -13H9V0H-9Z', 's', 3], [ell(14, 4.5, 0, 0, 6), 's', 4.5], ['M-13 9-7 29H7L13 9M-10 18H10M-6 10 5 28M6 10-5 28', 'm', 2.4]],
  honeycomb: [[hex(0, -15, 13), 'm'], [hex(-12.6, 7, 13), 'm'], [hex(12.6, 7, 13), 's'], [hex(0, 7, 0.1), 'm']],
  horns: [['M0 0C10 0 15 -4 18 -15C19 -20 17 -25 14 -29C27 -25 33 -12 29 1C25 13 12 17 0 17Z', 'M'], ['M0 20 6 25 0 31 -6 25Z', 's']],
  helm: [['M-19 -6C-19 -24 19 -24 19 -6V17L0 29-19 17Z', 'm'], ['M-14 -3H14V3H-14ZM-2 3H2V22H-2Z', 'b'], ['M-1 -20C0 -34 17 -34 24 -22C15 -25 9 -21 5 -17Z', 's']],
  hat: [['M-31 7C-24 16 24 16 31 7C34 19 14 25 0 25C-14 25-34 19-31 7ZM-17 10C-15 -11-13 -24-6 -22C-2 -20 2 -20 6 -22C13 -24 15 -11 17 10C8 14-8 14-17 10Z', 'm'], ['M-16 4C-7 8.500 7 8.500 16 4', 's', 5]],
  crystal: [['M-17 -22H17L30 -6 0 28-30 -6Z', 'm'], ['M-30 -6H30M-17 -22-10 -6 0 28 10 -6 17 -22M-10 -6 0 -22 10 -6', 'b', 2.2]],
  piston: [['M-18 -28H18V0H-18Z', 'm'], ['M-18 -20H18M-18 -12H18', 'b', 3.2], ['M-5 0H5V14H-5Z', 's'], [circ(0, 20, 7.5), 's', 5]],
  spears: [['M-22 27 15 -14', 'M', 4.5], ['M26 -30 22 -8 8 -20Z', 'M'], [circ(0, 4, 11), 's'], [circ(0, 4, 4), 'b']],
  rocket: [['M0 -32C13 -19 13 0 8 14H-8C-13 0-13 -19 0 -32Z', 'm'], ['M10 1 21 14 19 24 8 15Z', 'S'], [circ(0, -10, 5), 'b'], ['M-6 17H6L0 31Z', 's']],
  flag: [['M-24 -28V30', 's', 5], ['M-21 -27H29V9H-21Z', 'm'], ['M-21 -27H-8.500V-18H-21ZM4 -27H16.500V-18H4ZM-8.500 -18H4V-9H-8.500ZM16.500 -18H29V-9H16.500ZM-21 -9H-8.500V0H-21ZM4 -9H16.500V0H4ZM-8.500 0H4V9H-8.500ZM16.500 0H29V9H16.500Z', 'b']],
  anchor: [[circ(0, -22, 6), 's', 4.5], ['M0 -16V26M-13 -8H13M-24 7C-22 21-10 26 0 26C10 26 22 21 24 7', 'm', 5.5], ['M17 10 26 -3 31 13Z', 'M']],
  wave: [[circ(0, -17, 11), 's'], ['M-30 4q7.500 -10 15 0t15 0t15 0t15 0', 'm', 5.5], ['M-30 15q7.500 -10 15 0t15 0t15 0t15 0', 'm', 5.5], ['M-22 26q7.300 -10 14.700 0t14.700 0t14.700 0', 's', 5]],
  paw: [['M0 1C13 1 22 14 17 23C13 30 5 24 0 24C-5 24-13 30-17 23C-22 14-13 1 0 1Z', 'm'], [ell(6, 8, 10, 9, -15), 'M'], [ell(5.5, 7.5, 25, 23, -4), 'M'], ['M10 -26 13 -32 14 -25ZM25 -15 31 -19 29 -12Z', 'S']],
  flame: [['M2 -32C4 -16 24 -8 22 10C21 23 11 29 0 29C-13 29-22 21-21 8C-20 0-13 -4-11 -13C-7 -9-5 -6-5 -2C2 -8 5 -19 2 -32Z', 'm'], ['M1 3C4 10 11 12 9 19C7 26-7 27-9 18C-10 12-2 12 1 3Z', 's']],
  antlers: [['M2 27C5 14 21 12 21 -6V-28M10 14C12 4 9 -4 9 -14M21 -2C28 -6 30 -14 30 -21', 'M', 5], ['M0 14 7 22 0 31 -7 22Z', 's']],
  moonpine: [['M4 -31A29 29 0 1 0 29 8A23 23 0 0 1 4 -31Z', 'm'], ['M12 -14 22 0H17L26 12H16V22H8V12H-2L7 0H2Z', 's']],
  trumpet: [['M-30 -5H8C17 -5 23 -10 27 -19V17C23 8 17 3 8 3H-30Z', 'm'], ['M-15 3V11A6 6 0 0 0-9 17H3A6 6 0 0 0 9 11V3', 's', 4.5], ['M-10 -6V-15M-2 -6V-15M6 -6V-15', 's', 4.5]],
  skyline: [['M-30 26V3H-19V-11H-8V-21H-3V-32H3V-21H8V-4H16V-15H28V26Z', 'm'], ['M-13.500 -4V20M0 -13V20M22 -8V20', 'b', 3], ['M-31 27H31', 's', 4]],
  cloudbolt: [['M-19 5A12 12 0 0 1-18 -19A16 16 0 0 1 11 -23A14 14 0 0 1 20 5Z', 'm'], ['M6 -5H-7L-12 12H-3L-8 31L15 6H4Z', 's'], ['M6 -5H-7L-12 12H-3L-8 31L15 6H4Z', 'b', 1.6]],
  tophat: [['M-17 -24H17L14 14H-14ZM-28 13H28V21H-28Z', 'm'], ['M-15 3H15V11H-15Z', 's'], [star(4, 3.5, 11, 24, -21), 's']],
  bell: [['M0 -29C13 -29 14 -15 15 -4C16 6 20 10 25 17H-25C-20 10-16 6-15 -4C-14 -15-13 -29 0 -29Z', 'm'], [circ(0, 23, 6), 's'], ['M-18 9H18', 'b', 2.4], ['M-13 -8H13', 's', 4]],
  sunrise: [['M-18 9A18 18 0 0 1 18 9Z', 'm'], [[-72, -36, 0, 36, 72].map((a) => ray(a, 23, 34, 0, 9)).join(''), 's', 5], ['M-30 17H30M-19 26H19', 'm', 4.5]],
  mountain: [['M-32 24-8 -24 5 0 13 -12 32 24Z', 'm'], ['M-8 -24 1 -7-5 -3-10 -8-16 -5ZM13 -12 19 -2 13 1 8 -4Z', 's']],
  castle: [['M-20 27V-9H-27V-27H-17V-20H-5V-27H5V-20H17V-27H27V-9H20V27H8V13A8 8 0 0 0-8 13V27Z', 'm'], ['M-27 -9H27', 's', 4]],
  spark: [[star(4, 6, 19, 0, 0, -P / 4), 's'], [star(4, 7, 32), 'm'], [circ(0, 0, 4), 'b']],
  track: [['M0 29C-8 23-8 11-5 5L-1 -32 5 5C8 11 8 23 0 29Z', 'm'], ['M6 14 27 -16 23 6 8 24Z', 'M'], [circ(0, 17, 3.5), 's']],
  vinyl: [[circ(0, 0, 29), 'm'], [circ(0, 0, 23), 'b', 1.8], [circ(0, 0, 17.5), 'b', 1.8], [circ(0, 0, 11), 's'], [circ(0, 0, 3), 'b']],
  wizhat: [['M-16 14C-11 -7-4 -20 13 -32C9 -16 13 0 18 14ZM-30 13H30C26 25-26 25-30 13Z', 'm'], [star(5, 3.5, 8.5, 1, 1), 's']],
  snow: [[[0, 60, 120, 180, 240, 300].map((a) => { const p = at(a, 18), l = at(a - 16, 27), r = at(a + 16, 27); return `${ray(a, 0, 30)}M${l.map(n)}L${p.map(n)}L${r.map(n)}`; }).join(''), 'm', 4], [circ(0, 0, 6), 's']],
  comet: [['M-4 6-28 30M6 13-10 29M-11 -3-29 14', 'm', 5.5], [star(5, 8, 20, 9, -10), 's']],
  heart: [['M0 28C-36 4-30 -26-13 -26C-4 -26 0 -18 0 -13C0 -18 4 -26 13 -26C30 -26 36 4 0 28Z', 'm'], ['M-13 -3C-8 9 8 9 13 -3', 's', 5]],
  gear: [[poly(Array.from({ length: 36 }, (_, i) => at(i * 10 - 15, i % 4 < 2 ? 30 : 22))), 'm'], [circ(0, 0, 12), 'b'], [circ(0, 0, 7), 's']],
  bolt: [['M9 -32H-13L-20 5H-4L-11 32L22 -9H5Z', 'm']],
  prism: [['M0 -30 31 24H-31Z', 'm'], ['M0 -12 16 16H-16Z', 'b'], ['M0 -2 8.500 12H-8.500Z', 's']],
  tower: [['M-2 -32H2L5 -10H10V-4H7L16 25H8L4 9H-4L-8 25H-16L-7 -4H-10V-10H-5Z', 'm'], ['M-24 27H24', 's', 5]],
  sun: [[star(12, 19, 32), 's'], [circ(0, 0, 16), 'm']],
  swords: [['M-19 22 25 -28', 'M', 5.5], ['M-24 8-8 23M-20 23-27 30', 'S', 5]],
  trident: [['M0 30V-18M-19 -18V-9A19 15 0 0 0 19 -9V-18', 'm', 5.5], ['M0 -33 8 -17H-8Z', 'm'], ['M19 -32 26 -17H12Z', 'M'], ['M-9 17H9', 's', 5]],
  tail: [['M0 24C-6 10-6 5-10 -1C-23 1-32 -10-32 -25C-18 -25-6 -22 0 -9C6 -22 18 -25 32 -25C32 -10 23 1 10 -1C6 5 6 10 0 24Z', 'm'], ['M-29 26q7 -8 14.500 0t14.500 0t14.500 0t14.500 0', 's', 5]],
  fan: [['M0 26-31 -8A40 40 0 0 1 31 -8Z', 'm'], ['M0 26-17 -18M0 26V-22M0 26 17 -18', 'b', 2.2], ['M-23 1A32 32 0 0 1 23 1', 's', 4.5], [circ(0, 25, 5), 's']],
  fish: [['M-29 0C-15 -20 9 -20 19 0C9 20-15 20-29 0ZM14 0 32 -16V16Z', 'm'], [circ(-16, -4, 3.2), 'b'], ['M-6 -11C1 -4 1 4-6 11M4 -9C9 -3 9 3 4 9', 's', 3.5]],
  magatama: [['M0 -30A15 15 0 0 1 0 0A15 15 0 0 0 0 30A30 30 0 0 1 0 -30Z', 'm'], [circ(0, -15, 5), 'b'], [circ(14, 15, 11), 's']],
  dragonfly: [['M3 -11C14 -27 30 -26 32 -18C30 -9 13 -6 3 -8ZM3 -4C15 -4 28 3 28 10C21 14 8 5 3 1Z', 'S'], ['M0 -14V30', 'm', 6], [circ(0, -21, 7), 'm']],
  balloon: [['M0 -32C20 -32 26 -17 22 -4C19 6 11 10 7 14H-7C-11 10-19 6-22 -4C-26 -17-20 -32 0 -32Z', 'm'], ['M-8 -30C-15 -10-8 4-4 14M8 -30C15 -10 8 4 4 14', 'b', 2.2], ['M-7 19H7V29H-7Z', 's']],
  wheel: [[circ(0, 0, 18), 'm', 6], [[0, 45, 90, 135, 180, 225, 270, 315].map((a) => ray(a, 6, 31)).join(''), 'm', 4.5], [circ(0, 0, 8), 's']],
  apple: [['M0 -13C9 -22 26 -17 26 0C26 17 13 30 5 28C2 27-2 27-5 28C-13 30-26 17-26 0C-26 -17-9 -22 0 -13Z', 'm'], ['M2 -17C2 -28 11 -34 20 -32C20 -23 13 -17 2 -17Z', 's']],
  batwing: [['M2 -4C8 -21 19 -28 32 -26C28 -17 28 -8 30 3C24 -2 19 0 17 9C12 4 6 4 2 13Z', 'M'], ['M0 -20 6 -6 0 30-6 -6Z', 's']],
  link: [[ell(17, 10, -45, -10, 10), 'm', 6.5], [ell(17, 10, -45, 10, -10), 's', 6.5]],
  globe: [[circ(0, 0, 29), 'm'], [`M-29 0H29M0 -29V29M-25 -15H25M-25 15H25${ell(14, 29)}`, 'b', 2.2], ['M-31 20C-10 34 24 22 32 -14', 's', 4.5]],
  dice: [['M-20 -27H20Q27 -27 27 -20V20Q27 27 20 27H-20Q-27 27-27 20V-20Q-27 -27-20 -27Z', 'm'], [[[-14, -14], [14, -14], [-14, 14], [14, 14]].map(([x, y]) => circ(x, y, 5)).join(''), 'b'], [circ(0, 0, 7), 's']],
  laurel: [['M4 28C20 24 29 8 23 -18', 'M', 3], [[[14, 20, -20], [24, 9, -55], [27, -5, -80], [23, -20, -100]].map(([x, y, a]) => ell(7, 3.6, a, x, y)).join(''), 'M'], [star(5, 6, 14, 0, -3), 's']],
  kabuto: [['M-19 6C-19 -17 19 -17 19 6L29 22H16L10 11H-10L-16 22H-29Z', 'm'], ['M3 -9C13 -11 24 -19 21 -33C33 -20 24 -4 5 1Z', 'S'], [circ(0, -4, 4.5), 's']],
  wind: [['M-30 -8H8A9 9 0 1 0-1 -17', 'm', 5.5], ['M-30 3H20A10 10 0 1 1 10 13', 's', 5.5], ['M-22 14H-2A7.500 7.500 0 1 1-9.500 21.500', 'm', 5.5]],
  arrows: [[[-56, -28, 0, 28, 56].map((a) => ray(a, 14, 44, 0, 26)).join(''), 'm', 4], [[-56, -28, 0, 28, 56].map((a) => poly([at(a, 58, 0, 26), at(a - 9, 43, 0, 26), at(a + 9, 43, 0, 26)])).join(''), 'm'], [circ(0, 24, 7), 's']],
  viking: [['M18 2C30 2 32 -13 25 -29C38 -15 37 11 19 11Z', 'S'], ['M-19 10C-19 -20 19 -20 19 10ZM-22 11H22V19H-22Z', 'm'], ['M-3.500 -14H3.500V28H-3.500Z', 'b'], ['M-2 -14H2V28H-2Z', 's']],
  volcano: [['M-31 27-10 -5H10L31 27Z', 'm'], ['M-10 -5C-6 6-3 1 0 14C3 1 6 6 10 -5Z', 's'], ['M0 -12V-29M-9 -12-17 -25M9 -12 17 -25', 's', 5]],
  swirl: [['M0 1a5.500 5.500 0 0 1 11 0a12.500 12.500 0 0 1-25 0a19.500 19.500 0 0 1 39 0a26 26 0 0 1-47 15', 'm', 5.5], [circ(-22, -20, 5), 's']],
  compass: [[circ(0, 0, 21), 's', 4], [star(4, 7, 32), 'm'], [circ(0, 0, 4), 'b']],
  shell: [['M-9 27H9L11 19C31 10 33 -9 24 -18C15 -30-15 -30-24 -18C-33 -9-31 10-11 19Z', 'm'], ['M0 18V-20M-3 18-15 -17M3 18 15 -17M-6 18-24 -5M6 18 24 -5', 'b', 2.2], ['M-10 23H10', 's', 5]],
  five: [[star(5, 13, 32, 0, 3), 'm'], [star(5, 5.5, 13.5, 0, 3), 's']],
  propeller: [[[0, 120, 240].map((a) => { const [x, y] = at(a, 18); return ell(14, 7, a + 70, x, y); }).join(''), 'm'], [circ(0, 0, 8), 's']],
};
/** 枠の形 */
const FRAME = [circ(50, 50, 46), 'M50 4 92 14V48C92 73 74 89 50 97C26 89 8 73 8 48V14Z', 'M50 3 92 26V74L50 97 8 74V26Z', 'M50 3Q53 3 56 6L94 44Q98 50 94 56L56 94Q50 98 44 94L6 56Q2 50 6 44L44 6Q47 3 50 3Z', 'M19 6H81Q94 6 94 19V68Q94 77 86 81L50 97 14 81Q6 77 6 68V19Q6 6 19 6Z'];
const TABLE = `atl wings 2|bos knot 1|bkn hoop 2|cha honeycomb 0|chi horns 3|cle helm 2|dal hat 4|den crystal 3|det piston 2|gsw spears 4|hou rocket 1|ind flag 4|lac anchor 1|lal wave 2|mem paw 4|mia flame 2|mil antlers 3|min moonpine 0|nop trumpet 4|nyk skyline 2|okc cloudbolt 0|orl tophat 1|phi bell 4|phx sunrise 1|por mountain 2|sac castle 1|sas spark 3|tor track 1|uta vinyl 4|was wizhat 0
hokkaido snow 2|sendai comet 1|akita heart 4|ibaraki gear 0|utsunomiya bolt 1|gunma wings 0|altiri prism 2|chiba propeller 1|tokyo tower 3|sunrockers sun 0|kawasaki cloudbolt 2|yokohama compass 4|toyama feather 1|shinshu swords 0|sanen flame 1|mikawa trident 4|nagoya tail 0|shiga wave 1|kyoto fan 0|osaka fish 2|kobe anchor 2|shimane magatama 0|hiroshima dragonfly 1|saga balloon 4|nagasaki wheel 1|ryukyu castle 4
aomori apple 0|iwate horns 1|yamagata batwing 2|fukushima link 1|koshigaya mountain 1|saitama hat 2|tubc knot 4|efz globe 1|tachikawa dice 3|hachioji honeycomb 1|excellence laurel 0|niigata spark 2|kanazawa kabuto 0|fukui wind 1|gifu feather 0|shizuoka mountain 0|fe wings 1|nara antlers 0|okayama hoop 1|tokushima swirl 2|kagawa arrows 1|ehime viking 2|fukuoka wind 4|kumamoto bolt 3|kagoshima volcano 1
shinagawa skyline 0|shonan wave 0|mie shell 4|yamaguchi five 2`;
const PICK = new Map(TABLE.split(/[|\n]/).map((s) => { const [id, art, f] = s.split(' '); return [id, { art, f: +f }]; }));
export const emblemOf = (id: string) => PICK.get(id) ?? { art: 'five', f: 0 };
export const hasArt = (k: string) => Object.hasOwn(ART, k);
interface Ink { bg: string; m: string; s: string; b: string; text: string; dark: string }
const WHITE = '#f7f8fb', DARK = '#141a2c', far = (a: string, b: string) => colorGap(a, b) > 0.4 && Math.abs(lum(a) - lum(b)) > 0.2;
function inks(t: TeamData): Ink {
  const bg = t.c1, plain = lum(bg) > 0.55 ? DARK : WHITE, m = far(t.c2, bg) ? t.c2 : plain; let s = m === t.c2 ? plain : colorGap(t.c2, bg) > 0.3 && lum(t.c2) > 0.12 ? t.c2 : colorGap(WHITE, bg) > 0.3 && colorGap(WHITE, m) > 0.4 ? WHITE : mix(bg, plain, 0.5); if (colorGap(s, m) < 0.25) s = [WHITE, DARK].find((c) => colorGap(c, m) > 0.4 && colorGap(c, bg) > 0.3) ?? mix(bg, m, 0.5);
  return { bg, m, s, b: bg, text: Math.abs(lum(bg) - lum(m)) > 0.3 ? bg : lum(m) > 0.5 ? DARK : WHITE, dark: mix(bg, '#000000', 0.28) };
}
const RIBBON = 'M2 71H98L92 81 98 91H2L8 81Z', FONT = 'italic 900 21px "Arial Black",Impact,Arial,sans-serif';
/** 絵を置く場所と大きさ。ひし形は幅が狭いので小さくする */
const place = (f: number) => (f === 3 ? [50, 43, 0.72] : [50, 39.5, 0.9]);
/** 画面に出すエンブレム */
export function emblemSvg(t: TeamData, cls = 'crest') {
  const { art, f } = emblemOf(t.id), k = inks(t), [x, y, z] = place(f), sh = ([d, ink, w]: Shape) => { const c = k[ink.toLowerCase() as 'm' | 's' | 'b'], e = `<path d="${d}" ${w ? `fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"` : `fill="${c}"`}/>`; return ink < 'a' ? `${e}<g transform="scale(-1 1)">${e}</g>` : e; };
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="${FRAME[f]}" fill="${k.bg}" stroke="${k.m}" stroke-width="5.500" stroke-linejoin="round"/><path d="${FRAME[f]}" fill="none" stroke="${k.dark}" stroke-width="1.500" transform="translate(5 5) scale(.9)"/><g transform="translate(${x} ${y}) scale(${z})">${ART[art].map(sh).join('')}</g><path d="${RIBBON}" fill="${k.m}" stroke="${k.bg}" stroke-width="2"/><text x="50" y="88.500" text-anchor="middle" style="font:${FONT.replaceAll('"', "'")}" fill="${k.text}">${t.code}</text></svg>`;
}
/** コートの中央に描く。いまの原点を中心に、差し渡し size で描く */
export function drawEmblem(g: CanvasRenderingContext2D, t: TeamData, size: number) {
  const { art, f } = emblemOf(t.id), k = inks(t), [x, y, z] = place(f); g.save(); g.scale(size / 100, size / 100); g.translate(-50, -50); g.lineJoin = 'round'; g.lineCap = 'butt';
  const fill = (d: string, c: string) => { g.fillStyle = c; g.fill(new Path2D(d)); }, line = (d: string, c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.stroke(new Path2D(d)); };
  fill(FRAME[f], k.bg); line(FRAME[f], k.m, 5.5); g.save(); g.translate(x, y); g.scale(z, z);
  for (const [d, ink, w] of ART[art]) for (const flip of ink < 'a' ? [1, -1] : [1]) { g.save(); g.scale(flip, 1); const c = k[ink.toLowerCase() as 'm' | 's' | 'b']; if (w) line(d, c, w); else fill(d, c); g.restore(); }
  g.restore(); fill(RIBBON, k.m); line(RIBBON, k.bg, 2); g.fillStyle = k.text; g.font = FONT; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(t.code, 50, 88.5, 78); g.restore();
}
