import type { Input } from '../input/input.ts';
import { keyName, padName } from '../input/input.ts';
import { CURSOR, type View } from '../render/view.ts';
import { T_IDEAL, T_LAND, type Match } from '../sim/match.ts';
import type { Ev, TeamId } from '../sim/types.ts';
import { esc } from './dom.ts';
import { kitsOf } from './kit.ts';
import { stage } from './stage.ts';
import { clockText, qName } from '../sim/clock.ts';

/** 名字だけの短い名前 */
const brief = (s: string) => s.split(/[・ 　]/).at(/[一-龥]/.test(s) ? 0 : -1)!;
export class Hud {
  private root: HTMLElement; private el: Record<string, HTMLElement> = {}; private cache: Record<string, string> = {}; private timer = 0; private queue: { big: string; small: string; cls: string; t: number; c: string }[] = []; private wipeEl = document.getElementById('wipe')!; private colors = ['', ''];
  /** オンラインでは操作が少し後のコマに効く。その秒数だけ、シュートの目盛りを先に進めて見せる */
  lead = 0;
  constructor(root: HTMLElement) { this.root = root; }
  build(m: Match) {
    const k = kitsOf(m.o); this.colors = k.map((q) => q.shirt);
    const tm = (t: number) => `<div class="tm ${t ? 'r' : ''}" style="--c:${k[t].shirt}"><span>${esc(m.o.teams[t].code)}</span><b data-e="s${t}">0</b><i class="fouls" data-e="f${t}"></i></div>`;
    this.root.innerHTML = `<div class="bug">${tm(0)}<div class="time"><span data-e="q"></span><b data-e="clock"></b></div>${tm(1)}<div class="sclock" data-e="shot"></div></div><div class="banner" data-e="banner"></div>
      ${[0, 1].map((t) => `<div class="tag" data-e="tag${t}" style="--k:${CURSOR[t]}" hidden><span data-e="nm${t}"></span><span class="arrow"></span></div>`).join('')}
      <div class="meter" data-e="meter" hidden><i class="ok"></i><i class="best"></i><i class="pin" data-e="pin"></i></div><div class="timing" data-e="timing" hidden></div>
      <div class="me" data-e="me"><span data-e="mename"></span><span class="st"><i data-e="mest"></i></span></div><div class="help keys" data-e="help"></div><div class="subs" data-e="subs"></div><div class="drill" data-e="drill"></div><div class="replay" data-e="replay"></div>`; this.root.classList.toggle('prac', !!m.o.practice);
    this.el = {}; this.cache = {}; this.queue = []; this.timer = 0; this.root.querySelectorAll<HTMLElement>('[data-e]').forEach((e) => { this.el[e.dataset.e!] = e; });
  }
  clear() { this.root.classList.remove('prac'); this.root.innerHTML = ''; this.el = {}; }
  private set(k: string, v: string, html = false) { if (this.cache[k] !== v && this.el[k]) { this.cache[k] = v; if (html) this.el[k].innerHTML = v; else this.el[k].textContent = v; } }
  say(big: string, small = '', cls = '', t = 1.5, c = '') { this.queue.push({ big, small, cls, t, c }); if (this.queue.length > 2) this.queue.shift(); }
  drill(html: string) { this.set('drill', html, true); }
  wipe() { this.wipeEl.classList.remove('go'); void this.wipeEl.offsetWidth; this.wipeEl.classList.add('go'); }
  replay(html: string) { this.set('replay', html, true); this.root.classList.toggle('rep', !!html); }
  event(e: Ev, m: Match) {
    if (e.type === 'sub') { const l = m.o.teams[e.team].players, d = document.createElement('div'); d.style.setProperty('--c', this.colors[e.team]); d.innerHTML = `<b>${esc(m.o.teams[e.team].code)}</b>${esc(brief(l[e.out].name))} → <strong>${esc(brief(l[e.in].name))}</strong>`; this.el.subs.append(d); while (this.el.subs.childElementCount > 4) this.el.subs.firstElementChild!.remove(); setTimeout(() => d.remove(), 4200); }
    else if (e.type === 'call') this.say(e.title, e.note, '', 1.6, e.team >= 0 ? this.colors[e.team] : '');
    else if (e.type === 'score' && !e.ft && (e.buzzer || e.kind === 'dunk' || e.pts === 3)) this.say(e.buzzer ? 'ブザービーター！' : e.kind === 'dunk' ? 'ダンク！' : '3ポイント！', m.p[e.id].info.name, 'big', 1.2, this.colors[e.team]);
  }
  update(m: Match, view: View, input: Input, dt: number, me: TeamId, show: boolean) {
    if (!this.el.q) return; const R = m.R;
    this.set('q', qName(m.q)); this.set('clock', clockText(m.clock)); for (const t of [0, 1] as TeamId[]) { this.set(`s${t}`, String(m.score[t])); const n = m.fouls[t], pen = n >= (m.q > 4 ? R.bonusOt : R.bonus) - 1 || (R.late2 && m.lateFouls[t] >= 1); this.set(`f${t}`, `${pen ? '<em>相手FT</em>' : ''}${'<u></u>'.repeat(Math.min(5, n))}`, true); }
    const off = m.shotOff(), s = off ? '' : m.shot < 5 ? m.shot.toFixed(1) : String(Math.ceil(m.shot)); this.set('shot', s); this.el.shot.hidden = off; this.el.shot.classList.toggle('low', m.shot < 5); this.el.shot.classList.toggle('left', m.poss === 0);
    // お知らせ
    this.timer -= dt; if (this.timer <= 0) { const q = this.queue.shift(); if (q) { this.timer = q.t; this.el.banner.className = `banner ${q.cls}`; this.el.banner.innerHTML = `<div style="--c:${q.c || '#10245c'}"><b>${esc(q.big)}</b>${q.small ? `<span>${esc(q.small)}</span>` : ''}</div>`; } else if (this.el.banner.innerHTML) this.el.banner.innerHTML = ''; }
    const c = m.p[m.ctrl[me]], ball = m.owner();
    for (const t of [0, 1] as TeamId[]) { const g = this.el[`tag${t}`], q = m.p[m.ctrl[t]]; g.hidden = !show || !m.o.humans[t] || !q; if (g.hidden) continue; const at = view.screenOf(q.id); g.style.transform = `translate(${at.x * stage.w}px,${at.y * stage.h}px) translate(-50%,-100%)`; this.set(`nm${t}`, `${q.info.no} ${brief(q.info.name)}`); }
    // シュートの目盛り。黄色の所で離すとよい
    const sh = show && c && ball === c && (c.st === 'jumper' || c.st === 'ftshot') && !c.aim ? c : null; this.el.meter.hidden = !sh; if (sh) { const at = view.screenOf(sh.id, 1.5), W = T_LAND; this.el.meter.style.transform = `translate(${at.x * stage.w + 44}px,${at.y * stage.h - 45}px)`; this.el.meter.style.setProperty('--b', `${(T_IDEAL / W) * 100}%`); this.el.pin.style.bottom = `${Math.min(1, (sh.t + this.lead) / W) * 100}%`; }
    const tm = this.el.timing; tm.hidden = !(show && m.timingT < 0.9 && m.timingBy === me); if (!tm.hidden && c) { const d = m.lastTiming, a = Math.abs(d); this.set('timing', a < 0.035 ? 'ピッタリ！' : d < 0 ? (a > 0.13 ? '早すぎ' : '少し早い') : a > 0.13 ? '遅すぎ' : '少し遅い'); tm.className = `timing ${a < 0.035 ? 'good' : a < 0.085 ? 'fair' : ''}`; }
    if (c) { this.set('mename', `${c.info.no}　${c.info.name}　${m.o.practice ? '' : `反則${m.box[c.team][c.who].pf}`}`); this.el.mest.style.width = `${c.stamina * 100}%`; this.el.mest.className = c.stamina < 0.35 ? 'low' : ''; } this.el.me.hidden = !show;
    const attack = m.ctl ? m.poss === me : false, dev = input.device; this.root.classList.toggle('touch', dev === 'touch');
    if (dev !== 'touch') { const key = (a: 'pass' | 'shoot' | 'move' | 'lob' | 'dash' | 'call') => `<kbd>${esc(dev === 'pad' ? padName(input.bind.pad[a]) : keyName(input.bind.key[a]))}</kbd>`; this.set('help', `${key('pass')}${attack ? 'パス' : '選手切替'}　${key('shoot')}${attack ? 'シュート（押して、黄色で離す）' : 'ブロック・リバウンド'}　${key('move')}${attack ? 'ドリブル技' : 'スティール'}<br>${key('lob')}${attack ? '浮き球のパス' : '体を寄せる'}　${key('dash')}ダッシュ　${key('call')}${attack ? 'スクリーンを呼ぶ' : '味方に寄らせる'}`, true); }
  }
}
