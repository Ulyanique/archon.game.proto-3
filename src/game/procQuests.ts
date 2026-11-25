// Процедурные задания для поселений: 3 шаблона без нового контента
// Механики уже есть (враги/предмет/терминал) — генератор только выдаёт задание
import { hashInt, pick } from './noise';

export type ProcTemplate = 'clear' | 'fetch' | 'hack';
export interface ProcQuest { id: string; template: ProcTemplate; title: string; desc: string; target: { x: number; z: number; label: string; kind: string }; reward: { id: string; qty: number }[]; diff: number }

const TITLES: Record<ProcTemplate, string[]> = {
  clear: ['Зачистка: «Гости»', 'Тишина в руинах', 'Чужой периметр'],
  fetch: ['Доставка: ящик с «Тем»', 'Потерянный контейнер', 'Найти и принести'],
  hack: ['Взломать терминал', 'Сигнал в шуме', 'Доступ запрещён'],
};

export function generateProcQuest(rng: () => number, template: ProcTemplate, origin: { x: number; z: number }, worldDist: number): ProcQuest {
  const id = `proc_${hashInt(Math.round(origin.x), Math.round(origin.z), 92) % 10000}_${template}`;
  const title = pick(rng, TITLES[template]);
  const angle = rng() * Math.PI * 2, dist = 40 + hashInt(Math.round(origin.x), Math.round(origin.z), 17) % 90;
  const tx = Math.round(origin.x + Math.cos(angle) * dist), tz = Math.round(origin.z + Math.sin(angle) * dist);
  const diff = Math.min(65, 20 + Math.floor(worldDist / 6) + (template === 'hack' ? 8 : 0));
  const desc = template === 'clear' ? `Зачистить точку (${tx}, ${tz}) от мародёров.` : template === 'fetch' ? `Принести ящик из точки (${tx}, ${tz}).` : `Взломать терминал в точке (${tx}, ${tz}), сложность ${diff}.`;
  const reward = template === 'hack' ? [{ id: 'circuit', qty: 2 }, { id: 'credits', qty: 60 }] : template === 'fetch' ? [{ id: 'scrap_metal', qty: 6 }] : [{ id: 'ammo_545', qty: 18 }];
  return { id, template, title, desc, target: { x: tx, z: tz, label: title.split(':')[0], kind: 'side' }, reward, diff };
}

export function procQuestMarkers(q: any, _f: (k: string) => any, proc: Record<string, ProcQuest>): { x: number; z: number; label: string; kind: string }[] {
  if (!q || q.status !== 'active') return [];
  const p = proc[q.id]; return p ? [p.target] : [];
}
