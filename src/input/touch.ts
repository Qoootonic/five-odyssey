import { settings, type GroupId } from '../settings.ts';
import type { Btn, Pad } from '../sim/pad.ts';
import { clamp } from '../sim/util.ts';
import { stage, toStage } from '../ui/stage.ts';

const LONG = 0.17; // 長押しと見なすまでの秒数
const FLICK = 30; // フリックと見なす移動量(px)
const PUNI_R = 44;
/** パスのボタンから、狙いをつけたと見なす移動量(px) */
const AIM = 20;
/** ダッシュを始める倒し具合と、続ける倒し具合。「はじく」は一度走り出せば、指を離すか中心へ戻すまで続く */
const RUN = { flick: [1.35, 0.2], always: [0.19, 0.18], far: [1.18, 1.18] } as const;
/** はじいたと見なす速さ(px/ミリ秒)と、その間に動く最小の量(px) */
const SNAP = 0.42, SNAP_D = 16;
type Face = Btn | 'dash' | 'call';
const FACES: { id: Btn; key: string; at: [number, number]; att: string; def: string }[] = [
  { id: 'pass', key: 'A', at: [0, 1], att: 'パス', def: '切替' }, { id: 'lob', key: 'B', at: [1, 0], att: 'ロブ', def: '寄せる' },
  { id: 'shoot', key: 'X', at: [-1, 0], att: 'シュート', def: 'ブロック' }, { id: 'move', key: 'Y', at: [0, -1], att: 'ドリブル', def: '奪う' },
];
/** アクションボタンの並び。位置と大きさはボタンの単位で、親指の届く弧に置く。攻めと守りで同じ場所の役目が変わる */
const ACTS: { id: Face; at: [number, number]; size: number; att: string; def: string; hint?: string }[] = [
  { id: 'shoot', at: [0.5, -0.2], size: 1.6, att: 'シュート', def: 'ブロック' }, { id: 'pass', at: [-0.95, 0.75], size: 1.3, att: 'パス', def: '切替', hint: 'すべらせる' },
  { id: 'dash', at: [0.6, 1.4], size: 1.25, att: 'ダッシュ', def: 'ダッシュ', hint: 'はじくと技' }, { id: 'lob', at: [-1, -0.6], size: 1.1, att: 'ロブ', def: '寄せる' },
  { id: 'move', at: [-0.35, -1.65], size: 1, att: '', def: '奪う' }, { id: 'call', at: [-2.35, 0.95], size: 1.05, att: '壁を呼ぶ', def: '味方' },
];
/** アクションボタンを押している指。aim は狙っている向き */
interface Hold { f: Face; atk: boolean; x0: number; y0: number; x: number; y: number; aim: boolean; log: [number, number, number][]; flicked: number }
interface Stick { id: number; ox: number; oy: number; x: number; y: number; run?: boolean; log: [number, number, number][] }
interface Gesture { id: number; x0: number; y0: number; t0: number; held: Btn | null; done: boolean }
interface Pulse { btn: Btn | 'call'; power: number; dx: number; dz: number; on: boolean }

/** スマホ用の3つの操作方式。指ごとに別々に追うので同時押しできる */
export class Touch {
  el: HTMLElement;
  /** 自分のチームが攻めているか（毎フレーム更新） */
  attack = true;
  private stick: Stick | null = null;
  private gest: Gesture | null = null;
  private btns = new Map<number, Face>();
  private holds = new Map<number, Hold>();
  private pulses: Pulse[] = [];
  private visible = false;
  private editing = false;
  private drag: { id: number; g: GroupId } | null = null;
  private key = '';
  onPause: () => void = () => {};
  onEdit: () => void = () => {};
  /** 選手の大きさ */ onZoom: (d: number) => void = () => {};

  constructor(el: HTMLElement) {
    this.el = el;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const k of ['pointerup', 'pointercancel'] as const) el.addEventListener(k, (e) => this.up(e, k === 'pointercancel'));
    // 画面のスクロール・拡大・長押しメニューを止める
    for (const k of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(k, (e) => e.preventDefault(), { passive: false });
    for (const k of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) document.addEventListener(k, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  }

  reset() { this.stick = null; this.gest = null; this.btns.clear(); this.holds.clear(); this.pulses = []; }
  private unit() { return clamp(Math.min(stage.h * 0.15, stage.w * 0.08), 44, 74) * settings.size; }
  /** スティックの半径 */
  private reach() { return settings.touch === 'puni' ? PUNI_R : settings.touch === 'act' ? PUNI_R * settings.size : this.unit() * 1.05; }
  private center(g: GroupId): [number, number] { return [settings.pos[g][0] * stage.w, settings.pos[g][1] * stage.h]; }
  private hit(x: number, y: number): Face | null {
    const u = this.unit(), [cx, cy] = this.center('btns'), [dx, dy] = this.center('dash');
    let best: Face | null = null, bd = u * 0.85;
    const test = (f: Face, X: number, Y: number) => { const d = Math.hypot(x - X, y - Y); if (d < bd) (bd = d), (best = f); };
    for (const f of FACES) test(f.id, cx + f.at[0] * u * 0.98, cy + f.at[1] * u * 0.98);
    test('dash', dx, dy);
    test('call', dx - u * 1.12, dy);
    return best;
  }

  private hitAct(x: number, y: number): Face | null {
    const u = this.unit(), [cx, cy] = this.center('act'); let best: Face | null = null, bd = u * 0.45; // ボタンの外側に少しはみ出しても押せる
    for (const a of ACTS) if (this.attack ? a.att : a.def) { const d = Math.hypot(x - cx - a.at[0] * u, y - cy - a.at[1] * u) - (a.size * u) / 2; if (d < bd) (bd = d), (best = a.id); }
    return best;
  }
  private down(e: PointerEvent) {
    e.preventDefault();
    const [x, y] = toStage(e.clientX, e.clientY);
    try { this.el.setPointerCapture(e.pointerId); } catch { /* 合成イベント */ }
    if (this.editing) {
      const u = this.unit(), near = (settings.touch === 'act' ? (['act', 'stick'] as const) : (['dash', 'btns', 'stick'] as const)).find((g) => { const [a, b] = this.center(g); return Math.hypot(x - a, y - b) < u * (g === 'dash' ? 0.8 : g === 'act' ? 2.4 : 1.8); });
      if (near) this.drag = { id: e.pointerId, g: near };
      return;
    }
    if ((e.target as HTMLElement).closest('.t-pause')) { this.onPause(); return; }
    const z = (e.target as HTMLElement).closest<HTMLElement>('.t-zoom'); if (z) { this.onZoom(z.dataset.z === '+' ? 0.1 : -0.1); return; }
    if (settings.touch === 'act') {
      const f = this.hitAct(x, y); if (f) this.holds.set(e.pointerId, { f, atk: this.attack, x0: x, y0: y, x, y, aim: false, log: [[e.timeStamp, x, y]], flicked: 0 });
      else if (x < stage.w * 0.5 && !this.stick) this.stick = { id: e.pointerId, ox: x, oy: y, x, y, log: [[e.timeStamp, x, y]] };
      return;
    }
    if (settings.touch === 'pad') {
      const f = this.hit(x, y);
      if (f) this.btns.set(e.pointerId, f);
      else if (x < stage.w * 0.5 && !this.stick) { const [cx, cy] = this.center('stick'); this.stick = { id: e.pointerId, ox: cx, oy: cy, x, y, log: [[e.timeStamp, x, y]] }; }
    } else if (x < stage.w / 2) { if (!this.stick) this.stick = { id: e.pointerId, ox: x, oy: y, x, y, log: [[e.timeStamp, x, y]] }; }
    else if (!this.gest) this.gest = { id: e.pointerId, x0: x, y0: y, t0: performance.now(), held: null, done: false };
  }
  private move(e: PointerEvent) {
    const [x, y] = toStage(e.clientX, e.clientY);
    if (this.drag?.id === e.pointerId) {
      settings.pos[this.drag.g] = [clamp(x / stage.w, 0.06, 0.94), clamp(y / stage.h, 0.14, 0.88)];
      this.key = ''; this.onEdit();
      return;
    }
    const s = this.stick, g = this.gest, w = this.holds.get(e.pointerId);
    if (w) {
      w.x = x; w.y = y; const dx = x - w.x0, dy = y - w.y0, d = Math.hypot(dx, dy);
      if (w.atk && (w.f === 'pass' || w.f === 'lob')) w.aim = d > AIM; // 戻せば、狙いなしのパスになる
      if (w.f === 'dash') { // 走ったまま、はじいた向きへドリブル技。止めていた指は動きの知らせが来ないので、長くても0.08秒前からの動きとして測る
        w.log.push([e.timeStamp, x, y]); while (w.log.length > 2 && e.timeStamp - w.log[1][0] > 80) w.log.shift();
        const [t0, x0, y0] = w.log[0], l = Math.hypot(x - x0, y - y0);
        if (l > SNAP_D && l / clamp(e.timeStamp - t0, 16, 80) > SNAP && e.timeStamp - w.flicked > 300) { w.flicked = e.timeStamp; if (this.attack) this.pulses.push({ btn: 'move', power: 0.2, dx: (x - x0) / l, dz: (y - y0) / l, on: false }); }
      }
      return;
    }
    if (s?.id === e.pointerId) {
      s.x = x; s.y = y;
      if (settings.dash === 'flick' && !s.run) { // 直前の約0.08秒の動きが速ければダッシュ
        s.log.push([e.timeStamp, x, y]);
        while (s.log.length > 2 && e.timeStamp - s.log[1][0] > 80) s.log.shift();
        const [t0, x0, y0] = s.log[0], l = Math.hypot(x - x0, y - y0);
        if (l > SNAP_D && l / Math.max(16, e.timeStamp - t0) > SNAP) s.run = true;
      } else s.log = [[e.timeStamp, x, y]];
      if (settings.touch !== 'pad') { // 指が離れすぎたら根元がついてくる
        const d = Math.hypot(x - s.ox, y - s.oy), max = this.reach() * (settings.dash === 'far' || (settings.dash === 'flick' && !s.run) ? 1.5 : 1.1); // 近くでついてくるほど、すぐ逆へ向ける
        if (d > max) { s.ox = x - ((x - s.ox) / d) * max; s.oy = y - ((y - s.oy) / d) * max; }
      }
    } else if (g?.id === e.pointerId && !g.done && (!g.held || performance.now() - g.t0 < 350)) { // 長押しに入った直後でも、弾けばフリック
      const dx = x - g.x0, dy = y - g.y0, d = Math.hypot(dx, dy);
      if (d > FLICK) {
        g.done = true; g.held = null;
        const speed = d / Math.max(16, performance.now() - g.t0), power = clamp(speed * 0.3, 0.12, 0.7);
        const v = Math.abs(dy) > Math.abs(dx) * 0.8;
        const btn: Btn | 'call' = v && dy < 0 ? (this.attack ? 'lob' : 'shoot') : v ? 'call' : 'move'; // 上：ロブ／ブロック、下：味方を呼ぶ、横：ドリブル技／スティール
        this.pulses.push({ btn, power, dx: dx / d, dz: dy / d, on: false });
      }
    } else if (this.btns.has(e.pointerId) && settings.touch === 'pad') {
      const f = this.hit(x, y); // 指をずらして隣のボタンへ
      if (f) this.btns.set(e.pointerId, f);
    }
  }
  private up(e: PointerEvent, cancel: boolean) {
    if (this.drag?.id === e.pointerId) this.drag = null;
    if (this.stick?.id === e.pointerId) this.stick = null;
    const g = this.gest;
    if (g?.id === e.pointerId) {
      if (!g.held && !g.done && !cancel) this.pulses.push({ btn: 'pass', power: 0.1, dx: 0, dz: 0, on: false });
      this.gest = null;
    }
    this.btns.delete(e.pointerId);
    const w = this.holds.get(e.pointerId);
    if (w) {
      this.holds.delete(e.pointerId); // パスは離したときに出る。押している間に攻守が入れ替わったら、何もしない
      if (!cancel && w.atk && this.attack && (w.f === 'pass' || w.f === 'lob')) { const dx = w.x - w.x0, dy = w.y - w.y0, d = Math.max(1, Math.hypot(dx, dy)); this.pulses.push({ btn: w.f, power: 0.1, dx: w.aim ? dx / d : 0, dz: w.aim ? dy / d : 0, on: false }); }
    }
  }

  /** 1ステップ分の入力を足し込む */
  apply(p: Pad) {
    if (!this.visible) return;
    const s = this.stick;
    if (s) {
      const R = this.reach(), dx = (s.x - s.ox) / R, dy = (s.y - s.oy) / R, d = Math.hypot(dx, dy);
      if (d > 0.18) { const k = Math.min(1, d) / d; p.mx = dx * k; p.mz = dy * k; }
      const [on, keep] = RUN[settings.dash] ?? RUN.flick;
      s.run = d > (s.run ? keep : on);
      if (s.run) p.dash = true;
    }
    for (const f of this.btns.values()) p[f] = true;
    for (const w of this.holds.values()) {
      if (w.f === 'pass' || w.f === 'lob') { if (!w.atk) { if (!this.attack) p[w.f] = true; } else if (w.aim && this.attack) { const dx = w.x - w.x0, dy = w.y - w.y0, d = Math.hypot(dx, dy); p.ax = dx / d; p.az = dy / d; } } // 狙っている味方に印が出る
      else if (w.f === 'dash' || w.atk === this.attack) p[w.f] = true;
    }
    const g = this.gest;
    if (g && !g.done && !g.held && performance.now() - g.t0 > LONG * 1000) g.held = this.attack ? 'shoot' : 'lob';
    if (g?.held) p[g.held] = true;
    const q = this.pulses[0];
    if (q) {
      if (q.on) this.pulses.shift(); // 離したことを1ステップ伝える
      else {
        q.on = true; p[q.btn] = true;
        if (this.attack) { p.ax = q.dx; p.az = q.dz; }
      }
    }
  }

  update(show: boolean, attack: boolean, editing = false) {
    this.attack = attack;
    if (show !== this.visible || editing !== this.editing) { this.visible = show; this.editing = editing; this.reset(); this.key = ''; }
    this.el.hidden = !show && !editing;
    if (this.el.hidden) return;
    this.el.classList.toggle('edit', editing);
    const mode = editing && settings.touch === 'puni' ? 'pad' : settings.touch, u = this.unit();
    const key = [mode, attack, stage.w, stage.h, settings.size, settings.opacity, editing, JSON.stringify(settings.pos)].join();
    if (key !== this.key) {
      this.key = key;
      const at = (x: number, y: number, s: number) => `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px`;
      const pause = '<div class="t-pause"><i></i><i></i></div><div class="t-zoom" data-z="+">＋</div><div class="t-zoom z2" data-z="-">－</div>';
      if (mode === 'act') {
        const [sx, sy] = this.center('stick'), [ax, ay] = this.center('act'), R = this.reach();
        this.el.innerHTML = `${pause}<div class="t-base" style="${at(sx, sy, R * 2)}"></div><div class="t-knob" style="${at(sx, sy, R)}"></div>
          ${ACTS.map((a) => { const n = attack ? a.att : a.def; return n ? `<div class="t-btn t-act t-${a.id}" data-f="${a.id}" style="${at(ax + a.at[0] * u, ay + a.at[1] * u, a.size * u)}"><span>${n}${attack && a.hint ? `<small>${a.hint}</small>` : ''}</span></div>` : ''; }).join('')}<div class="t-aim" hidden></div>`;
      } else if (mode === 'pad') {
        const [sx, sy] = this.center('stick'), [bx, by] = this.center('btns'), [dx, dy] = this.center('dash');
        this.el.innerHTML = `${pause}<div class="t-base" style="${at(sx, sy, u * 2.5)}"></div><div class="t-knob" style="${at(sx, sy, u * 1.15)}"></div>
          ${FACES.map((f) => `<div class="t-btn t-${f.id} " data-f="${f.id}" style="${at(bx + f.at[0] * u * 0.98, by + f.at[1] * u * 0.98, u * 1.12)}">${attack ? f.att : f.def}</div>`).join('')}
          <div class="t-btn t-dash" data-f="dash" style="${at(dx, dy, u)}">ダッシュ</div><div class="t-btn t-head" data-f="call" style="${at(dx - u * 1.12, dy, u)}">${attack ? '呼ぶ' : '味方'}</div>`;
      } else {
        this.el.innerHTML = `${pause}<div class="t-base" hidden></div><div class="t-knob" hidden></div>
          <div class="t-hint">${attack ? 'タップ：パス<br>長押しして離す：シュート<br>横フリック：ドリブル技<br>上フリック：ロブパス<br>下フリック：スクリーンを呼ぶ' : 'タップ：選手切替<br>長押し：体を寄せる<br>上フリック：ブロック<br>横フリック：スティール<br>下フリック：味方が寄る'}</div>`;
      }
      this.el.style.setProperty('--o', String(settings.opacity));
    }
    const base = this.el.querySelector<HTMLElement>('.t-base')!, knob = this.el.querySelector<HTMLElement>('.t-knob')!, s = this.stick;
    const R = mode === 'pad' ? u * 1.05 : this.reach();
    if (mode === 'act') {
      const [hx, hy] = s ? [s.ox, s.oy] : this.center('stick'); Object.assign(base.style, { left: `${hx - R}px`, top: `${hy - R}px` }); Object.assign(knob.style, { left: `${hx - R / 2}px`, top: `${hy - R / 2}px` }); base.classList.toggle('rest', !s && !editing); knob.classList.toggle('rest', !s && !editing);
      const aim = this.el.querySelector<HTMLElement>('.t-aim')!, w = [...this.holds.values()].find((q) => q.aim && q.atk && attack); aim.hidden = !w;
      if (w) { const a = ACTS.find((q) => q.id === w.f)!, [cx, cy] = this.center('act'); Object.assign(aim.style, { left: `${cx + a.at[0] * u}px`, top: `${cy + a.at[1] * u}px`, transform: `rotate(${Math.atan2(w.y - w.y0, w.x - w.x0)}rad)` }); aim.style.setProperty('--r', `${(a.size * u) / 2}px`); }
    }
    if (mode === 'puni') {
      base.hidden = knob.hidden = !s;
      if (s) { Object.assign(base.style, { left: `${s.ox - R}px`, top: `${s.oy - R}px`, width: `${R * 2}px`, height: `${R * 2}px` }); Object.assign(knob.style, { left: `${s.ox - 26}px`, top: `${s.oy - 26}px`, width: '52px', height: '52px' }); }
    }
    const dx = s ? s.x - s.ox : 0, dy = s ? s.y - s.oy : 0, d = Math.hypot(dx, dy), k = d > R ? R / d : 1;
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    base.classList.toggle('run', !!s?.run); knob.classList.toggle('run', !!s?.run);
    const on = new Set<Face>([...this.btns.values(), ...[...this.holds.values()].filter((w) => w.atk === attack || w.f === 'dash').map((w) => w.f)]);
    this.el.querySelectorAll<HTMLElement>('[data-f]').forEach((b) => b.classList.toggle('on', on.has(b.dataset.f as Face)));
  }
}
