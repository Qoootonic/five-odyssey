import { stage } from './stage.ts';

export const esc = (s: string | number) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let picker: HTMLInputElement | null = null;
/** ファイルを選んでもらう。iPhoneでは、画面に置いていない部品だと選んだ後の知らせが来ないことがあるので、見えない形で置いておく。種類も絞らない（選べなくなることがある） */
export function pickFile(use: (f: File) => void, none?: () => void) {
  picker?.remove(); const i = (picker = document.createElement('input')); i.type = 'file'; i.tabIndex = -1; i.setAttribute('aria-hidden', 'true'); i.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  i.addEventListener('change', () => { const f = i.files?.[0]; if (f) use(f); else none?.(); }); i.addEventListener('cancel', () => none?.()); document.body.append(i); i.click();
}
/** ファイルを文字として読む。うまくいかなければ別の読み方でもう一度 */
export const readText = (f: File) => f.text().catch(() => new Promise<string>((ok, ng) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ng(r.error); r.readAsText(f); }));

/** キーボードとパッドで動かせるボタンのまとまり */
export class Nav {
  root: HTMLElement;
  private cur: HTMLElement | null = null;
  onBack: (() => void) | null = null;
  /** 選択が動いた・決定したとき（効果音用） */
  onAct: (k: 'tick' | 'ok') => void = () => {};
  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('pointerover', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (b) this.focus(b, false);
    });
  }
  private items() { return [...this.root.querySelectorAll<HTMLElement>('[data-nav]:not([disabled])')]; }
  /** 中身を差し替える。選択中の項目は id で引き継ぐ */
  show(html: string, handlers: Record<string, () => void>, back: (() => void) | null = null, first?: string) {
    const keep = first ?? this.cur?.dataset.nav;
    const scroll = [...this.root.querySelectorAll('.list')].map((l) => l.scrollTop);
    this.root.innerHTML = html;
    this.root.querySelectorAll('.list').forEach((l, i) => { l.scrollTop = scroll[i] ?? 0; });
    this.onBack = back;
    for (const el of this.items()) el.onclick = () => { this.onAct('ok'); handlers[el.dataset.nav!]?.(); };
    this.cur = null;
    const it = this.items();
    const f = it.find((e) => e.dataset.nav === keep) ?? it[0];
    if (f) this.focus(f);
  }
  clear() { this.root.innerHTML = ''; this.cur = null; this.onBack = null; }
  get open() { return this.root.childElementCount > 0; }
  focus(el: HTMLElement, scroll = true) {
    this.cur?.classList.remove('focus');
    this.cur = el; el.classList.add('focus');
    if (scroll) el.scrollIntoView({ block: 'nearest' });
  }
  move(dx: number, dy: number) {
    if (stage.rot) [dx, dy] = [-dy, dx];
    const it = this.items();
    if (!this.cur || !it.includes(this.cur)) { if (it[0]) this.focus(it[0]); return; }
    const a = this.cur.getBoundingClientRect();
    const near = (lo: number, hi: number, lo2: number, hi2: number) => Math.max(0, lo2 - hi, lo - hi2); // 区間の離れ具合
    let best: HTMLElement | null = null, bs = 1e9;
    for (const e of it) {
      if (e === this.cur) continue;
      const b = e.getBoundingClientRect();
      const cx = (b.left + b.right - a.left - a.right) / 2, cy = (b.top + b.bottom - a.top - a.bottom) / 2;
      const main = dx ? cx * dx : cy * dy;
      if (main <= 4) continue;
      const off = dx ? near(a.top, a.bottom, b.top, b.bottom) : near(a.left, a.right, b.left, b.right);
      if (dx && off > 0 && main < 30) continue;
      const s = main + off * 3 + Math.abs(dx ? cy : cx) * 0.2;
      if (s < bs) (bs = s), (best = e);
    }
    if (best) { this.focus(best); this.onAct('tick'); }
  }
  ok() { this.cur?.click(); }
}

/** 文字をファイルとして渡す。スマホでは共有の画面を開き、使えなければダウンロードする */
export async function giveFile(name: string, text: string): Promise<'ok' | 'cancel'> {
  const f = new File([text], name, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return 'ok'; } catch (e) { if ((e as Error).name === 'AbortError') return 'cancel'; }
  const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return 'ok';
}
