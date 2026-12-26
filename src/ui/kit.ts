import type { TeamData } from '../sim/types.ts';
import { lum, rgb } from './color.ts';

/** ユニフォームの柄 */
export const PATTERNS = ['無地', '脇のライン', '細い縦じま', '胸の帯', 'たすき', 'すそのぼかし', '肩の切り替え', '中央の縦帯', 'V字', '左右の切り替え'] as const;
export interface Kit { shirt: string; shorts: string; trim: string; /** 柄の色 */ pat: string; num: string; edge: string; pattern: number }
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return (h ^ (h >>> 13)) >>> 0; };
export const colorGap = (a: string, b: string) => { const p = rgb(a), q = rgb(b); return Math.hypot((p[0] - q[0]) * 0.9, (p[1] - q[1]) * 1.2, (p[2] - q[2]) * 0.8); };
const on = (bg: string, ...want: string[]) => want.find((w) => Math.abs(lum(bg) - lum(w)) > 0.3) ?? (lum(bg) > 0.5 ? '#141a2c' : '#ffffff');
export const mix = (a: string, b: string, k: number) => { const p = rgb(a), q = rgb(b); return `#${p.map((v, i) => Math.round((v + (q[i] - v) * k) * 255).toString(16).padStart(2, '0')).join('')}`; };
const WHITE = '#f6f7fa', DARK = '#171b28';
const make = (shirt: string, a: string, b: string, pattern: number, shorts = shirt): Kit => {
  const num = on(shirt, a, b); let pat = [a, b, mix(shirt, lum(shirt) > 0.5 ? '#000000' : '#ffffff', 0.22)].find((c) => colorGap(c, shirt) > 0.22)!;
  if (colorGap(pat, num) < 0.25 && pattern > 1) pat = mix(shirt, pat, 0.3); // 番号が埋もれないように、同じ色の柄は薄くする
  return { shirt, shorts, trim: colorGap(a, shirt) > 0.25 ? a : on(shirt, b), pat, num, edge: on(num, shirt, b, a), pattern };
};
/** チームの1stと2nd。どちらもチームカラーから作り、柄はチームごとに変わる */
export function kitsFor(t: TeamData): [Kit, Kit] {
  const h = hash(t.id), n = hash(`${t.id}/2`), p1 = 1 + (h % 9), p2 = (p1 + 2 + (n % 6)) % 10;
  const first = make(t.c1, t.c2, WHITE, p1, h % 5 === 0 && colorGap(t.c1, t.c2) > 0.4 ? t.c2 : t.c1);
  const alt = [WHITE, t.c2, DARK, mix(t.c1, '#000000', 0.55), mix(t.c1, '#ffffff', 0.72)], from = n % 3 === 0 ? 1 : n % 3 === 1 ? 0 : 0;
  const base = [alt[from], ...alt].find((c) => colorGap(c, t.c1) > 0.5 && colorGap(c, first.shorts) > 0.4 && Math.abs(lum(c) - lum(t.c1)) > 0.16) ?? (lum(t.c1) > 0.5 ? DARK : WHITE);
  return [first, make(base, t.c1, t.c2, p2)];
}
/** 2着の見分けやすさ。1以上なら十分。上着どうし、パンツどうし、上着とパンツの色の離れ具合で見る */
export const contrast = (a: Kit, b: Kit) => Math.min(colorGap(a.shirt, b.shirt) / 0.5, colorGap(a.shorts, b.shorts) / 0.4, colorGap(a.shirt, b.shorts) / 0.32, colorGap(a.shorts, b.shirt) / 0.32);
export const clash = (a: Kit, b: Kit) => contrast(a, b) < 0.75;
/** 色が近いときは、違う色の方を自動で選ぶ。両方1st → アウェーが2nd → ホームが2nd の順に試す */
export function autoKits(home: TeamData, away: TeamData, keepHome?: 0 | 1): [0 | 1, 0 | 1] {
  const h = kitsFor(home), a = kitsFor(away); let best: [0 | 1, 0 | 1] = [0, 1], bs = -1;
  for (const [i, j] of [[0, 0], [0, 1], [1, 0], [1, 1]] as [0 | 1, 0 | 1][]) { if (keepHome !== undefined && i !== keepHome) continue; const c = Math.min(1, contrast(h[i], a[j])); if (c > bs + 0.02) { bs = c; best = [i, j]; } if (bs >= 1) break; }
  return best;
}
export function kitsOf(m: { teams: [TeamData, TeamData]; kits?: [0 | 1, 0 | 1] }): [Kit, Kit] { const [i, j] = m.kits ?? autoKits(...m.teams); return [kitsFor(m.teams[0])[i], kitsFor(m.teams[1])[j]]; }
/** 選ぶ画面で見せるユニフォームの絵 */
export function kitSvg(k: Kit, no = '7') {
  const id = `k${hash(JSON.stringify(k) + no).toString(36)}`, body = 'M22 6 Q24 34 12 42 L12 100 H76 V42 Q64 34 66 6 H56 Q52 24 44 24 Q36 24 32 6Z';
  const pt = ['', `<path d="M12 42h7v58h-7zM69 42h7v58h-7z" fill="${k.pat}"/>`, [...Array(7)].map((_, i) => `<path d="M${17 + i * 9} 0v100" stroke="${k.pat}" stroke-width="1.6"/>`).join(''), `<path d="M0 44h90v22H0z" fill="${k.pat}"/>`, `<path d="M10 30 78 84v16L10 48z" fill="${k.pat}"/>`, `<linearGradient id="${id}g" x2="0" y2="1"><stop offset=".45" stop-color="${k.pat}" stop-opacity="0"/><stop offset="1" stop-color="${k.pat}"/></linearGradient><path d="M0 0h90v100H0z" fill="url(#${id}g)"/>`, `<path d="M0 0h90v32H0z" fill="${k.pat}"/>`, `<path d="M36 0h16v100H36z" fill="${k.pat}"/>`, `<path d="M10 40 44 66 78 40v14L44 80 10 54z" fill="${k.pat}"/>`, `<path d="M44 0h46v100H44z" fill="${k.pat}"/>`][k.pattern];
  return `<svg viewBox="0 0 88 136" class="kit" aria-hidden="true"><clipPath id="${id}"><path d="${body}"/></clipPath><path d="${body}" fill="${k.shirt}"/><g clip-path="url(#${id})">${pt}</g><path d="M22 6Q24 34 12 42M66 6Q64 34 76 42M32 6Q36 24 44 24Q52 24 56 6" fill="none" stroke="${k.trim}" stroke-width="3.4"/><path d="M12 102H76L80 132H49L44 116 39 132H8Z" fill="${k.shorts}"/><path d="M12 101.500H76" stroke="${k.trim}" stroke-width="3.500"/><path d="M8 130.500H39M49 130.500H80" stroke="${k.trim}" stroke-width="3"/><text x="44" y="76" text-anchor="middle" font-size="34" font-weight="900" font-family="Arial Black,Arial,sans-serif" fill="${k.num}" stroke="${k.edge}" stroke-width="2.500" paint-order="stroke">${no}</text></svg>`;
}
