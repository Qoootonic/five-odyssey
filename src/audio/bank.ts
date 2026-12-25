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
export const storeOwn = (s: string | null) => run<unknown>('readwrite', (f) => (s ? f.put(s, 'own') : f.delete('own')) as IDBRequest<unknown>);
export const loadOwn = async () => { try { return ((await run('readonly', (s) => s.get('own'))) as string | undefined) ?? null; } catch { return null; } };
