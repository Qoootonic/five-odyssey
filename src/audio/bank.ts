/** 読み込んだファイル（サウンドフォントと自分用データ）を、この端末の中に置いておく */
const open = () => new Promise<IDBDatabase>((ok, ng) => {
  const r = indexedDB.open('five-odyssey', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error);
});
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  try { return await new Promise<T>((ok, ng) => { const r = f(db.transaction('files', mode).objectStore('files')); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); }); } finally { db.close(); }
};
export const storeBank = (b: ArrayBuffer | null) => run<unknown>('readwrite', (s) => (b ? s.put(b, 'bank') : s.delete('bank')) as IDBRequest<unknown>);
export const loadBank = async () => { try { return ((await run('readonly', (s) => s.get('bank'))) as ArrayBuffer | undefined) ?? null; } catch { return null; } };
/** 返事が来ないまま止まるのを防ぐ */
export const within = <T>(p: Promise<T>, ms: number) => new Promise<T>((ok, ng) => { const t = setTimeout(() => ng(new Error('時間切れ')), ms); p.then(ok, ng).finally(() => clearTimeout(t)); });
const OWN = 'five-odyssey:own';
/** 自分用データをしまう。null で消す。ふつうの置き場所が使えなければ localStorage に置く。できたかを返す */
export async function storeOwn(s: string | null) {
  let db = true; try { await within(run<unknown>('readwrite', (f) => (s ? f.put(s, 'own') : f.delete('own')) as IDBRequest<unknown>), 5000); } catch { db = false; }
  try { if (s && !db) { localStorage.setItem(OWN, s); return true; } localStorage.removeItem(OWN); } catch { /* 下で db の結果を返す */ }
  return db;
}
export async function loadOwn() {
  try { const s = localStorage.getItem(OWN); if (s) return s; } catch { /* 次を見る */ }
  try { return ((await within(run('readonly', (s) => s.get('own')), 5000)) as string | undefined) ?? null; } catch { return null; }
}
