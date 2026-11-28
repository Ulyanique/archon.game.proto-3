// Клиент облачных сохранений и Зала славы (PostgreSQL через /api/*).
import { checksum, readSave, writeSave } from './save';
import { useGame } from './store';
import { run } from './runstats';
import { computeScore } from '@/lib-score';

export interface CloudMeta { slot: string; name: string; level: number; area: string; playMin: number; updatedAt: string; sum: string }
export interface HallEntry {
  id: number; callsign: string; archetype: string; level: number; kills: number; headshots: number;
  quests: number; codex: number; playMin: number; score: number; outcome: string; createdAt: string;
}

export function playerKey(): string {
  try {
    let k = localStorage.getItem('archon.key');
    if (!k || !/^[a-zA-Z0-9-]{16,64}$/.test(k)) {
      k = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem('archon.key', k);
    }
    return k;
  } catch { return 'anonymous-session-key'; }
}

export async function cloudList(): Promise<CloudMeta[]> {
  const r = await fetch(`/api/cloud?key=${playerKey()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('cloud list');
  return (await r.json()).saves as CloudMeta[];
}

export async function cloudPush(slot: string, meta: { name: string; level: number; area: string; playMin: number }): Promise<void> {
  const payload = await readSave(slot);
  if (!payload) throw new Error('Локальный слот пуст');
  const data = JSON.stringify(payload);
  const r = await fetch('/api/cloud', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key: playerKey(), slot, meta, data, sum: String(checksum(data)) }),
  });
  if (r.status === 409) throw new Error('В облаке нет свободных слотов (максимум 8)');
  if (r.status === 413) throw new Error('Сохранение слишком велико');
  if (!r.ok) throw new Error('Облако недоступно');
}

/** Скачивает слот из облака в локальный IndexedDB (с проверкой контрольной суммы). */
export async function cloudPull(slot: string): Promise<boolean> {
  const r = await fetch(`/api/cloud?key=${playerKey()}&slot=${encodeURIComponent(slot)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('Не найдено в облаке');
  const { save } = await r.json();
  if (String(checksum(save.data)) !== save.sum) throw new Error('Облачная копия повреждена');
  await writeSave(slot, JSON.parse(save.data), { name: save.name, level: save.level, area: save.area, playMin: save.playMin });
  return true;
}

export async function cloudDelete(slot: string): Promise<void> {
  await fetch(`/api/cloud?key=${playerKey()}&slot=${encodeURIComponent(slot)}`, { method: 'DELETE' });
}

export async function fetchHall(): Promise<HallEntry[]> {
  const r = await fetch('/api/hall', { cache: 'no-store' });
  if (!r.ok) throw new Error('hall');
  return (await r.json()).entries as HallEntry[];
}

export function currentRunSummary(playMin: number) {
  const g = useGame.getState();
  const quests = Object.values(g.quests).filter((q) => q.status === 'done').length;
  const s = { level: g.character.level, kills: run.kills, headshots: run.headshots, quests, codex: g.codex.length, playMin };
  return { ...s, score: computeScore(s), callsign: g.character.name, archetype: g.character.archetype };
}

export async function submitRun(playMin: number, outcome: 'death' | 'retired'): Promise<HallEntry> {
  const sum = currentRunSummary(playMin);
  const r = await fetch('/api/hall', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...sum, outcome }) });
  if (!r.ok) throw new Error('Не удалось записать забег');
  return (await r.json()).entry as HallEntry;
}
