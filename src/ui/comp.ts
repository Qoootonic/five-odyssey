import { leaders, roundName, rounds, table, winner, wins, type Comp } from '../modes/comp.ts';
import type { TeamData } from '../sim/types.ts';
import { esc } from './dom.ts';
/** 大会の画面の中身。名簿（似た名前か本物か）とエンブレムは呼ぶ側から受け取る */
export interface Look { team: (id: string) => TeamData; crest: (t: TeamData) => string }
const pct = (v: number) => (v === 1 ? '1.000' : v.toFixed(3).replace(/^0/, ''));
export function standings(c: Comp, L: Look) {
  const l = table(c), top = l[0];
  return `<table class="ctb"><thead><tr><th>順位　チーム</th><td>勝</td><td>敗</td><td>勝率</td><td>差</td><td>得点</td><td>失点</td><td>得失</td></tr></thead><tbody>${l.map((r, i) => { const t = L.team(r.id), gb = (top.w - r.w + r.l - top.l) / 2; return `<tr class="${r.id === c.me ? 'mineq' : ''} ${c.po && i === c.po - 1 ? 'cut' : ''}"><th>${i + 1}　${L.crest(t)}${esc(t.name)}</th><td>${r.w}</td><td>${r.l}</td><td>${pct(r.pct)}</td><td>${i && gb ? gb.toFixed(1) : '-'}</td><td>${r.pf}</td><td>${r.pa}</td><td>${r.pf - r.pa > 0 ? '+' : ''}${r.pf - r.pa}</td></tr>`; }).join('')}</tbody></table>${c.po ? `<small>黄色の線より上の${c.po}チームがプレーオフに進みます。</small>` : ''}<small>勝率が並んだら、直接対決、得失点差、総得点、抽選の順で決めます。「差」は首位とのゲーム差です。</small>`;
}
export function bracketView(c: Comp, L: Look) {
  if (!c.ko.length) return `<p>リーグ戦が終わると、上位${c.po}チームの組み合わせが決まります。</p>`; const n = c.ko[0].length, cols = Math.log2(n) + 1;
  return `<div class="brk">${Array.from({ length: cols }, (_, r) => `<div class="rd"><small>${roundName(c, r)}</small><div class="ties">${Array.from({ length: n / 2 ** r }, (_, i) => {
    const t = c.ko[r]?.[i]; if (!t) return '<div class="tie"><div><span>　</span></div><div><span>　</span></div></div>'; const w = winner(t, c.best), k = wins(t), side = (id: string, j: 0 | 1) => { const q = L.team(id); return `<div class="${w ? (w === id ? 'w' : 'x') : ''}">${L.crest(q)}<span>${esc(q.short)}</span><b>${c.best > 1 ? (t.g.length ? k[j] : '') : (t.g[0]?.s[j] ?? '')}</b></div>`; };
    return `<div class="tie ${t.a === c.me || t.b === c.me ? 'mineq' : ''}">${side(t.a, 0)}${side(t.b, 1)}</div>`; }).join('')}</div></div>`).join('')}</div>`;
}
const line = (L: Look, me: string, h: string, a: string, s: [number, number] | null, ot: number) => `<tr class="${h === me || a === me ? 'mineq' : ''}"><td>${esc(L.team(h).short)} ${L.crest(L.team(h))}</td><td style="text-align:center"><b>${s ? `${s[0]} - ${s[1]}` : '対'}</b>${ot ? '（延長）' : ''}</td><th>${L.crest(L.team(a))}${esc(L.team(a).short)}</th></tr>`;
export function schedule(c: Comp, L: Look) {
  const ko = c.ko.map((r, i) => `<b>${roundName(c, i)}</b><table class="ctb days">${r.flatMap((t) => (t.g.length ? t.g.map((g) => line(L, c.me, t.a, t.b, g.s, g.ot)) : [line(L, c.me, t.a, t.b, null, 0)])).join('')}</table>`).reverse(), now = Math.min(c.round, rounds(c) - 1);
  const lg = Array.from({ length: rounds(c) }, (_, r) => r).sort((a, b) => (a === now ? -1 : b === now ? 1 : a < now && b < now ? b - a : a < now ? -1 : b < now ? 1 : a - b)).map((r) => `<b>第${r + 1}節</b><table class="ctb days">${c.fix.filter((f) => f.r === r).map((f) => line(L, c.me, f.h, f.a, f.g?.s ?? null, f.g?.ot ?? 0)).join('')}</table>`); return ko.concat(lg).join('');
}
export function leaderView(c: Comp, L: Look) {
  if (!Object.keys(c.stats).length) return '<p>試合が終わると、選手の成績が出ます。</p>'; const nameOf = (id: string, key: string) => L.team(id).players.find((p) => (p.key ?? p.name) === key)?.name ?? key;
  return `<div class="lead4">${([['得点', 1], ['リバウンド', 2], ['アシスト', 3], ['3ポイント成功', 6], ['スティール', 4], ['ブロック', 5]] as const).map(([n, at]) => `<table class="ctb"><thead><tr><th>${n}（1試合平均）</th><td></td></tr></thead><tbody>${leaders(c, at, 5).map((p, i) => `<tr class="${p.team === c.me ? 'mineq' : ''}"><th>${i + 1}　${L.crest(L.team(p.team))}${esc(nameOf(p.team, p.name))}</th><td>${p.v.toFixed(1)}</td></tr>`).join('')}</tbody></table>`).join('')}</div><small>自分の試合は実際の記録、ほかの試合は選手の能力から決めた記録です。</small>`;
}
