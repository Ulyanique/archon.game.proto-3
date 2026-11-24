// Сохранения: IndexedDB, версионирование, контрольные суммы, автоматические резервные копии.
export const SAVE_VERSION = 2;
const DB = 'archon', STORE = 'saves';

export interface SaveMeta { slot: string; ts: number; name: string; level: number; area: string; v: number; playMin: number }
interface Rec { slot: string; ts: number; meta: SaveMeta; data: string; sum: number }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'slot' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const t = db.transaction(STORE, mode); const rq = fn(t.objectStore(STORE));
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  }));
}
export const checksum = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** миграции между версиями сохранений */
export function migrate(p: any): any {
  if (!p.v || p.v < 2) { p.v = 2; p.misc = p.misc || {}; }
  return p;
}

export async function writeSave(slot: string, payload: any, meta: Omit<SaveMeta, 'slot' | 'ts' | 'v'>) {
  const data = JSON.stringify({ ...payload, v: SAVE_VERSION });
  const prev = await tx<Rec | undefined>('readonly', (s) => s.get(slot)).catch(() => undefined);
  if (prev) await tx('readwrite', (s) => s.put({ ...prev, slot: slot + '.bak' })).catch(() => undefined);
  const rec: Rec = { slot, ts: Date.now(), meta: { ...meta, slot, ts: Date.now(), v: SAVE_VERSION }, data, sum: checksum(data) };
  await tx('readwrite', (s) => s.put(rec));
}

export async function readSave(slot: string): Promise<any | null> {
  for (const key of [slot, slot + '.bak']) {
    try {
      const rec = await tx<Rec | undefined>('readonly', (s) => s.get(key));
      if (!rec) continue;
      if (checksum(rec.data) !== rec.sum) { console.warn('Повреждённое сохранение', key); continue; }
      return migrate(JSON.parse(rec.data));
    } catch (e) { console.warn(e); }
  }
  return null;
}

export async function listSaves(): Promise<SaveMeta[]> {
  try {
    const all = await tx<Rec[]>('readonly', (s) => s.getAll());
    return all.filter((r) => !r.slot.endsWith('.bak')).map((r) => r.meta).sort((a, b) => b.ts - a.ts);
  } catch { return []; }
}
export const deleteSave = (slot: string) => tx('readwrite', (s) => s.delete(slot)).then(() => tx('readwrite', (s) => s.delete(slot + '.bak'))).catch(() => undefined);
