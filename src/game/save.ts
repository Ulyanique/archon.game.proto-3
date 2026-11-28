// Сохранения: IndexedDB, версионирование, контрольные суммы, автоматические резервные копии.
export const SAVE_VERSION = 3;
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
  // v1→2: misc контейнер
  if (!p.v || p.v < 2) { p.v = 2; p.misc = p.misc || {}; }
  // v2→3: снапшот стал Snapshot (durability/procQuests и все поля из fresh)
  if (p.v < 3) {
    p.v = 3;
    // дозаполняем отсутствующие поля из fresh() — без импорта цикла, inline defaults
    const def: any = {
      hp: 100, stamina: 100, hunger: 0, thirst: 0, rad: 0, credits: 100,
      inventory: [], equipped: { weapon: null, armor: null }, hotbar: Array(8).fill(null),
      mags: {}, durability: {}, quests: {}, flags: {}, rep: { obshchina: 0, eidos: 0 },
      karma: 0, codex: [], discovered: [], companion: { met: false, recruited: false, rel: 0 },
      time: 16 * 60 + 30, procQuests: {},
      character: { name: 'Безымянный', gender: 'м', archetype: 'custom', background: 'drifter', special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 }, tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [] },
    };
    for (const k of Object.keys(def)) if (p[k] === undefined) p[k] = def[k];
  }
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
