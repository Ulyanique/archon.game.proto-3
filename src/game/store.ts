import { create } from 'zustand';
import { ITEMS, PERKS, SKILLS, SPECIAL_KEYS, xpForLevel, MAX_LEVEL, type SkillKey, type SpecialKey, type FactionKey } from './data';
import { repairCost } from './durability';
import { skillCostFor, skillCap } from './skills';
import { buyMultiplier, sleepCost, radScrubCost, trainCost, repairCreditCost } from './economy';
import { hashInt, mulberry32, pick } from './noise';
import { bus } from './bus';

export interface Character {
  name: string; gender: 'м' | 'ж'; archetype: string; background: string;
  special: Record<SpecialKey, number>; tags: SkillKey[]; invested: Partial<Record<SkillKey, number>>;
  level: number; xp: number; skillPoints: number; perkPoints: number; perks: string[];
}
export interface Stack { id: string; qty: number }
export interface QuestState { status: 'active' | 'done' | 'failed'; stage: number; notes: string[]; outcome?: string }
export interface Note { id: number; text: string; kind: 'info' | 'good' | 'bad' | 'xp' }
export type Panel = null | 'inventory' | 'character' | 'skills' | 'perks' | 'quests' | 'map' | 'factions' | 'companions' | 'archive' | 'settings' | 'pause' | 'journal';

export const DEFAULT_BINDINGS: Record<string, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', crouch: 'ControlLeft', jump: 'Space',
  interact: 'KeyE', reload: 'KeyR', grab: 'KeyG', inventory: 'KeyI', character: 'KeyC', map: 'KeyM', journal: 'KeyJ',
  menu: 'Tab', tactical: 'KeyT', endTurn: 'Enter', flashlight: 'KeyF', focus: 'KeyQ', overwatch: 'KeyV',
};
export const BIND_LABELS: Record<string, string> = {
  forward: 'Вперёд', back: 'Назад', left: 'Влево', right: 'Вправо', sprint: 'Бег', crouch: 'Приседание', jump: 'Прыжок',
  interact: 'Взаимодействие', reload: 'Перезарядка', grab: 'Схватить объект', inventory: 'Инвентарь', character: 'Персонаж',
  map: 'Карта', journal: 'Журнал', menu: 'Быстрое меню', tactical: 'Тактический режим', endTurn: 'Закончить ход', flashlight: 'Фонарь',
  focus: 'Прицелиться (тактика)', overwatch: 'Овервотч (тактика)',
};

export interface Settings {
  quality: 'low' | 'medium' | 'high' | 'ultra'; sens: number; adsSens: number; invertY: boolean; fov: number;
  master: number; music: number; sfx: number; ambient: number; survival: 'off' | 'light' | 'normal';
  minimap: boolean; compass: boolean; markers: boolean; bindings: Record<string, string>; autosave: boolean;
  /** сила тряски камеры (урон, взрывы), 0 — выключена */
  shake: number;
  /** покачивание камеры при ходьбе, 0 — выключено */
  bob: number;
}
const loadSettings = (): Settings => {
  const def: Settings = { quality: 'medium', sens: 1, adsSens: 0.6, invertY: false, fov: 75, master: 0.8, music: 0.6, sfx: 0.8, ambient: 0.7, survival: 'light', minimap: true, compass: true, markers: true, bindings: { ...DEFAULT_BINDINGS }, autosave: true, shake: 1, bob: 1 };
  try {
    const raw = localStorage.getItem('archon.settings');
    if (raw) { const p = JSON.parse(raw); return { ...def, ...p, bindings: { ...DEFAULT_BINDINGS, ...(p.bindings || {}) } }; }
  } catch { /* ignore */ }
  return def;
};

export interface UiState {
  panel: Panel;
  dialogue: { npcId: string; name: string; node: string; role?: string; dlg: string; trader?: 'general' | 'medical' } | null;
  terminal: { id: string; content: string } | null;
  loot: { id: string; name: string } | null;
  trade: { npcId: string; name: string; kind: 'general' | 'medical' } | null;
  lock: { doorId: string; name: string } | null;
  craft: boolean;
  dead: boolean;
}
const emptyUi: UiState = { panel: null, dialogue: null, terminal: null, loot: null, trade: null, lock: null, craft: false, dead: false };

export const defaultSpecial = (): Record<SpecialKey, number> => ({ STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 });

export type ProcTemplate = 'clear' | 'fetch' | 'hack';
export interface ProcDef { id: string; template: ProcTemplate; title: string; desc: string; target: { x: number; z: number; label: string; kind: string }; reward: { id: string; qty: number }[]; diff: number }

export interface Snapshot {
  character: Character; hp: number; stamina: number; hunger: number; thirst: number; rad: number; credits: number; inventory: Stack[];
  equipped: { weapon: string | null; armor: string | null }; hotbar: (string | null)[]; mags: Record<string, number>;
  quests: Record<string, QuestState>; flags: Record<string, any>; rep: Record<FactionKey, number>; karma: number; codex: string[];
  discovered: string[]; companion: { met: boolean; recruited: boolean; rel: number }; time: number;
  /** Прочность оружия по id, 0..100 (отсутствует = 100 %). */
  durability: Record<string, number>;
  procQuests: Record<string, ProcDef>;
}

interface Game extends Snapshot {
  phase: 'menu' | 'create' | 'loading' | 'playing';
  loadingText: string; loadingPct: number;
  ui: UiState; notes: Note[]; settings: Settings; companionPresent: boolean;
  setPhase: (p: Game['phase']) => void;
  setLoading: (t: string, p: number) => void;
  newGame: (c: Character) => void;
  restore: (s: Snapshot) => void;
  snapshot: () => Snapshot;
  notify: (text: string, kind?: Note['kind']) => void;
  dismissNote: (id: number) => void;
  setUi: (u: Partial<UiState>) => void;
  closeUi: () => void;
  addItem: (id: string, qty?: number) => void;
  removeItem: (id: string, qty?: number) => boolean;
  count: (id: string) => number;
  equip: (id: string) => void;
  useItem: (id: string) => void;
  giveXp: (n: number, why?: string) => void;
  spendSkill: (k: SkillKey) => void;
  takePerk: (id: string) => void;
  hasPerk: (id: string) => boolean;
  skill: (k: SkillKey) => number;
  check: (k: SkillKey, diff: number, bonus?: number) => 'full' | 'partial' | 'fail';
  chance: (k: SkillKey, diff: number) => number;
  special: (k: SpecialKey) => number;
  setFlag: (k: string, v: any) => void;
  flag: (k: string) => any;
  addRep: (f: FactionKey, n: number) => void;
  addKarma: (n: number) => void;
  startQuest: (id: string, note: string) => void;
  advanceQuest: (id: string, stage: number, note?: string) => void;
  finishQuest: (id: string, status: 'done' | 'failed', outcome: string, note?: string) => void;
  discover: (id: string) => void;
  addCodex: (id: string) => void;
  setHotbar: (i: number, id: string | null) => void;
  updateSettings: (s: Partial<Settings>) => void;
  setMag: (id: string, n: number) => void;
  /** Сколько очков навыков стоит следующая ступень навыка. */
  skillCost: (k: SkillKey) => number;
  /** Снять прочность с оружия (кламп 0..100), отсутствует = новое. */
  wearWeapon: (id: string, amount: number) => void;
  /** Полный ремонт на верстаке за металлолом. Возвращает успех. */
  repairWeapon: (id: string) => boolean;
  maxHp: () => number;
  carryCap: () => number;
  weight: () => number;
  price: (id: string, buying: boolean) => number;
  setHp: (n: number) => void;
  /** Добавить (или снять, если n < 0) рентген заражения; кламп 0..100. */
  addRad: (n: number) => void;
  /** Изменить отношения компаньона. Возвращает новое значение. При rel < −40 Мира уходит навсегда (miraLeft). */
  adjustCompanionRel: (delta: number) => number;
  /** «Стоки» экономики: ночёвка, дезактивация, обучение за кредиты, ремонт за кредиты. */
  paySleep: () => boolean;
  scrubRad: () => boolean;
  trainSkill: (k: SkillKey) => boolean;
  traderRepair: (id: string) => boolean;
  /** Множитель цены для услуг (тот же, что у price buying). */
  serviceMult: () => number;
  procQuests: Record<string, ProcDef>;
  genProcQuest: (origin: { x: number; z: number }, template: ProcTemplate) => string | null;
  tickProcQuests: (px: number, pz: number) => void;
}

let noteId = 1;
const PROC_TITLES: Record<ProcTemplate, string[]> = {
  clear: ['Зачистка: «Гости»', 'Тишина в руинах', 'Чужой периметр'],
  fetch: ['Доставка: ящик с «Тем»', 'Потерянный контейнер', 'Найти и принести'],
  hack: ['Взломать терминал', 'Сигнал в шуме', 'Доступ запрещён'],
};

const fresh = (): Snapshot => ({
  character: { name: 'Безымянный', gender: 'м', archetype: 'custom', background: 'drifter', special: defaultSpecial(), tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [] },
  hp: 100, stamina: 100, hunger: 0, thirst: 0, rad: 0, credits: 100, inventory: [], equipped: { weapon: null, armor: null },
  hotbar: Array(8).fill(null), mags: {}, durability: {}, quests: {}, flags: {}, rep: { obshchina: 0, eidos: 0 }, karma: 0, codex: [], discovered: [],
  companion: { met: false, recruited: false, rel: 0 }, time: 16 * 60 + 30, procQuests: {},
});

export const useGame = create<Game>((set, get) => ({
  ...fresh(),
  phase: 'menu', loadingText: '', loadingPct: 0, ui: { ...emptyUi }, notes: [], settings: loadSettings(), companionPresent: false,
  setPhase: (phase) => set({ phase }),
  setLoading: (loadingText, loadingPct) => set({ loadingText, loadingPct }),

  newGame: (c) => {
    const f = fresh();
    f.character = c;
    const bg = c.background;
    if (bg === 'courier') f.rep.eidos = 15;
    if (bg === 'native') f.rep.obshchina = 15;
    if (bg === 'drifter') f.credits += 100;
    f.inventory = [{ id: 'pistol_r9', qty: 1 }, { id: 'ammo_9mm', qty: 36 }, { id: 'wrench', qty: 1 }, { id: 'ration', qty: 2 }, { id: 'water', qty: 2 }, { id: 'bandage', qty: 2 }, { id: 'grenade', qty: 2 }, { id: 'jacket', qty: 1 }];
    f.durability = {};
    if (c.archetype === 'engineer') f.inventory.push({ id: 'toolkit', qty: 1 });
    if (c.archetype === 'scout') f.inventory.push({ id: 'lockpicks', qty: 1 });
    if (c.archetype === 'scientist') f.inventory.push({ id: 'multitool', qty: 1 });
    if (c.archetype === 'soldier') f.inventory.push({ id: 'carbine_bee', qty: 1 }, { id: 'ammo_545', qty: 60 });
    f.equipped = { weapon: c.archetype === 'soldier' ? 'carbine_bee' : 'pistol_r9', armor: 'jacket' };
    f.hotbar = [f.equipped.weapon, 'wrench', 'grenade', 'bandage', null, null, null, null];
    f.mags = { pistol_r9: 12, carbine_bee: 30 };
    // стартовое здоровье = максимум на 1 уровне (80 + END*10 + level*5)
    f.hp = 80 + c.special.END * 10 + 5 + (c.perks.includes('survivor') ? 20 : 0);
    set({ ...f, notes: [], ui: { ...emptyUi }, companionPresent: false });
  },
  restore: (s) => set({ ...s, durability: s.durability ?? {}, procQuests: (s as any).procQuests ?? {}, notes: [], ui: { ...emptyUi }, companionPresent: s.companion.recruited }),
  snapshot: () => {
    const g = get();
    return JSON.parse(JSON.stringify({
      character: g.character, hp: g.hp, stamina: g.stamina, hunger: g.hunger, thirst: g.thirst, rad: g.rad, credits: g.credits, inventory: g.inventory,
      equipped: g.equipped, hotbar: g.hotbar, mags: g.mags, durability: g.durability, quests: g.quests, flags: g.flags, rep: g.rep, karma: g.karma, codex: g.codex,
      discovered: g.discovered, companion: g.companion, time: g.time, procQuests: g.procQuests,
    }));
  },

  notify: (text, kind = 'info') => {
    const id = noteId++;
    set((s) => ({ notes: [...s.notes.slice(-5), { id, text, kind }] }));
    setTimeout(() => get().dismissNote(id), 5200);
  },
  dismissNote: (id) => set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
  setUi: (u) => set((s) => ({ ui: { ...s.ui, ...u } })),
  closeUi: () => set({ ui: { ...emptyUi } }),

  addItem: (id, qty = 1) => {
    if (id === 'credits') { set((s) => ({ credits: s.credits + qty })); return; }
    set((s) => {
      const inv = s.inventory.map((x) => ({ ...x }));
      const def = ITEMS[id];
      const ex = inv.find((x) => x.id === id);
      if (ex && def?.stack !== false && (def?.stack || def?.cat === 'ammo')) ex.qty += qty;
      else if (ex && def?.stack) ex.qty += qty;
      else if (ex) ex.qty += qty; // нестекуемые считаются счётчиком
      else inv.push({ id, qty });
      return { inventory: inv };
    });
  },
  removeItem: (id, qty = 1) => {
    if (id === 'credits') { if (get().credits < qty) return false; set((s) => ({ credits: s.credits - qty })); return true; }
    const have = get().count(id);
    if (have < qty) return false;
    set((s) => {
      let inv = s.inventory.map((x) => (x.id === id ? { ...x, qty: x.qty - qty } : x)).filter((x) => x.qty > 0);
      const eq = { ...s.equipped };
      if (!inv.find((x) => x.id === eq.weapon)) eq.weapon = null;
      if (!inv.find((x) => x.id === eq.armor)) eq.armor = null;
      inv = inv.slice();
      return { inventory: inv, equipped: eq };
    });
    return true;
  },
  count: (id) => (id === 'credits' ? get().credits : get().inventory.find((x) => x.id === id)?.qty ?? 0),
  equip: (id) => {
    const d = ITEMS[id];
    if (!d || get().count(id) < 1) return;
    if (d.weapon) set((s) => ({ equipped: { ...s.equipped, weapon: id } }));
    else if (d.armor) set((s) => ({ equipped: { ...s.equipped, armor: id } }));
  },
  useItem: (id) => {
    const g = get(); const d = ITEMS[id];
    if (!d || g.count(id) < 1) return;
    const heal = (d.heal ?? 0) * (g.hasPerk('field_medic') ? 1.5 : 1);
    if (d.cat === 'med' && id !== 'antirad') {
      if (g.hp >= g.maxHp()) { g.notify('Здоровье уже полное'); return; }
      g.removeItem(id, 1);
      set({ hp: Math.min(g.maxHp(), g.hp + heal), stamina: id === 'stim' ? 100 : g.stamina });
      g.notify(`${d.name}: +${Math.round(heal)} здоровья`, 'good');
    } else if (id === 'antirad') { g.removeItem(id, 1); set({ rad: 0 }); g.notify('Радиация выведена', 'good'); }
    else if (d.cat === 'food') { g.removeItem(id, 1); set({ hunger: Math.max(0, g.hunger - 45), hp: Math.min(g.maxHp(), g.hp + 4) }); g.notify('Голод утолён'); }
    else if (d.cat === 'water') { g.removeItem(id, 1); set({ thirst: Math.max(0, g.thirst - 50) }); g.notify('Жажда утолена'); }
    else if (d.weapon || d.armor) g.equip(id);
    else if (id === 'data_shard') { g.addCodex('courier_log'); g.notify('Воспроизведён аудиодневник — запись добавлена в Архив', 'good'); }
    else if (id === 'archon_fragment') { g.addCodex('fragment'); g.notify('Фрагмент гудит. В голове — чужая мысль, похожая на вопрос.'); }
    else g.notify('Этот предмет нельзя использовать напрямую');
  },
  giveXp: (n, why) => {
    const s = get(); const c = { ...s.character };
    const lvlBefore = c.level;
    c.xp += n;
    let lvl = false;
    while (c.level < MAX_LEVEL && c.xp >= xpForLevel(c.level)) {
      c.xp -= xpForLevel(c.level); c.level++; lvl = true;
      c.skillPoints += 5 + c.special.INT;
      if (c.level % 2 === 0) c.perkPoints++;
    }
    set({ character: c });
    s.notify(`+${n} опыта${why ? ' — ' + why : ''}`, 'xp');
    if (lvl) {
      // +5 к максимуму здоровья за каждый новый уровень, к текущему здоровью тоже
      const gained = 5 * (c.level - lvlBefore);
      set({ hp: Math.min(get().maxHp(), get().hp + gained) });
      s.notify(`Новый уровень: ${c.level}! Очки навыков: ${c.skillPoints} · +${gained} к максимуму здоровья`, 'good');
    }
  },
  spendSkill: (k) => {
    const s = get(); const c = { ...s.character, invested: { ...s.character.invested } };
    const cur = c.invested[k] || 0;
    const cost = skillCostFor(cur);
    const cap = skillCap(c.perks);
    if (s.skill(k) >= cap) { s.notify(c.perks.includes('master') ? 'Навык на максимуме' : 'Предел 80 — нужен перк «Мастер своего дела»', 'bad'); return; }
    if (c.skillPoints < cost) { s.notify(`Не хватает очков навыков (нужно ${cost})`, 'bad'); return; }
    c.skillPoints -= cost; c.invested[k] = cur + 1;
    set({ character: c });
  },
  takePerk: (id) => {
    const s = get(); const p = PERKS.find((x) => x.id === id);
    if (!p || s.character.perkPoints < 1 || s.character.perks.includes(id) || s.character.level < p.level) return;
    for (const k of Object.keys(p.req || {}) as SpecialKey[]) if (s.character.special[k] < (p.req as any)[k]) return;
    if (p.skill && s.skill(p.skill[0]) < p.skill[1]) return;
    set({ character: { ...s.character, perkPoints: s.character.perkPoints - 1, perks: [...s.character.perks, id] } });
    if (id === 'survivor') set({ hp: s.hp + 20 });
    s.notify(`Перк получен: ${p.name}`, 'good');
  },
  hasPerk: (id) => get().character.perks.includes(id),
  special: (k) => get().character.special[k],
  skill: (key) => {
    const g = get(); const c = g.character;
    const def = SKILLS.find((s) => s.key === key)!;
    let v = def.base(c.special) + (c.invested[key] || 0) * 2 + (c.tags.includes(key) ? 20 : 0);
    const p = c.perks;
    if (p.includes('tech_genius') && (key === 'hacking' || key === 'science' || key === 'engineering')) v += 10;
    if (p.includes('field_medic') && key === 'medicine') v += 15;
    if (p.includes('negotiator') && key === 'speech') v += 15;
    if (g.count('lockpicks') && key === 'lockpicking') v += 10;
    if (g.count('toolkit') && (key === 'repair' || key === 'engineering')) v += 10;
    if (g.count('multitool') && key === 'hacking') v += 10;
    const bg = c.background;
    if ((bg === 'courier' && key === 'electronics') || (bg === 'native' && key === 'survival') || (bg === 'fugitive' && key === 'science') || (bg === 'drifter' && key === 'stealth')) v += 10;
    if (g.companionPresent && key === 'hacking') v += 10;
    return Math.min(130, Math.round(v));
  },
  chance: (k, diff) => {
    const g = get();
    const v = g.skill(k) + (g.character.special.LCK - 5) * 2;
    return Math.max(0, Math.min(1, (v - diff + 15) / 30));
  },
  check: (k, diff, bonus = 0) => {
    const g = get();
    const v = g.skill(k) + bonus + (g.character.special.LCK - 5) * 2;
    const score = v - diff + (Math.random() * 30 - 15);
    return score >= 0 ? 'full' : score >= -18 ? 'partial' : 'fail';
  },
  setFlag: (k, v) => set((s) => ({ flags: { ...s.flags, [k]: v } })),
  flag: (k) => get().flags[k],
  addRep: (f, n) => {
    set((s) => ({ rep: { ...s.rep, [f]: Math.max(-100, Math.min(100, s.rep[f] + n)) } }));
    const nm = f === 'obshchina' ? 'Община Шлюза' : 'Технократы «Эйдос»';
    get().notify(`${nm}: репутация ${n > 0 ? '+' : ''}${n}`, n > 0 ? 'good' : 'bad');
  },
  addKarma: (n) => set((s) => ({ karma: s.karma + n })),
  startQuest: (id, note) => {
    if (get().quests[id]) return;
    set((s) => ({ quests: { ...s.quests, [id]: { status: 'active', stage: 1, notes: [note] } } }));
    get().notify('Новое задание добавлено в журнал', 'good');
  },
  advanceQuest: (id, stage, note) => {
    const q = get().quests[id];
    if (!q || q.status !== 'active' || stage <= q.stage) return;
    set((s) => ({ quests: { ...s.quests, [id]: { ...q, stage, notes: note ? [...q.notes, note] : q.notes } } }));
    get().notify('Журнал обновлён');
  },
  finishQuest: (id, status, outcome, note) => {
    const q = get().quests[id] || { status: 'active', stage: 1, notes: [] };
    set((s) => ({ quests: { ...s.quests, [id]: { ...q, status, outcome, notes: note ? [...q.notes, note] : q.notes } } }));
    get().notify(status === 'done' ? 'Задание выполнено' : 'Задание провалено', status === 'done' ? 'good' : 'bad');
  },
  discover: (id) => { if (!get().discovered.includes(id)) { set((s) => ({ discovered: [...s.discovered, id] })); } },
  addCodex: (id) => { if (!get().codex.includes(id)) set((s) => ({ codex: [...s.codex, id] })); },
  setHotbar: (i, id) => set((s) => { const h = s.hotbar.slice(); h[i] = id; return { hotbar: h }; }),
  updateSettings: (p) => {
    set((s) => ({ settings: { ...s.settings, ...p } }));
    try { localStorage.setItem('archon.settings', JSON.stringify(get().settings)); } catch { /* ignore */ }
  },
  setMag: (id, n) => set((s) => ({ mags: { ...s.mags, [id]: n } })),
  skillCost: (k) => skillCostFor(get().character.invested[k] || 0),
  wearWeapon: (id, amount) => set((s) => ({ durability: { ...s.durability, [id]: Math.max(0, Math.min(100, (s.durability[id] ?? 100) - amount)) } })),
  repairWeapon: (id) => {
    const s = get();
    const d = s.durability[id] ?? 100;
    const cost = repairCost(d);
    if (cost <= 0) { s.notify('Оружие в отличном состоянии', 'info'); return false; }
    if (s.count('scrap_metal') < cost) { s.notify(`Не хватает металлолома — нужен ×${cost}`, 'bad'); return false; }
    s.removeItem('scrap_metal', cost);
    set((st) => ({ durability: { ...st.durability, [id]: 100 } }));
    s.notify('Оружие отремонтировано', 'good');
    s.giveXp(6, 'ремонт');
    return true;
  },
  maxHp: () => 80 + get().character.special.END * 10 + get().character.level * 5 + (get().hasPerk('survivor') ? 20 : 0),
  carryCap: () => 40 + get().character.special.STR * 10,
  weight: () => get().inventory.reduce((a, s) => a + (ITEMS[s.id]?.weight ?? 0) * s.qty, 0),
  setHp: (n) => set({ hp: Math.max(0, Math.min(get().maxHp(), n)) }),
  addRad: (n) => set((s) => ({ rad: Math.max(0, Math.min(100, s.rad + n)) })),
  adjustCompanionRel: (delta) => {
    const s = get();
    const rel = Math.max(-100, Math.min(100, s.companion.rel + delta));
    // точка невозврата: rel < −40 и спутница ещё с вами — она уходит навсегда
    const farewell = rel < -40 && s.companion.recruited && !s.flags.miraLeft;
    set((st) => ({
      companion: { ...st.companion, rel, ...(farewell ? { recruited: false } : {}) },
      ...(farewell ? { companionPresent: false, flags: { ...st.flags, miraLeft: true } } : {}),
    }));
    if (farewell) {
      bus.emit('companion:dismiss'); // движок деспавнит её и возвращает в посёлок
      get().notify('Мира снимает с ремня нашивку и молча кладёт её на ящик. «Нет. Я больше не иду с тобой.» Она уходит, не оборачиваясь.', 'bad');
    }
    return rel;
  },
  price: (id, buying) => {
    const g = get(); const d = ITEMS[id];
    if (!d) return 0;
    const barter = g.skill('barter');
    let m: number;
    if (buying) {
      m = 1.45 - barter / 260 - (g.hasPerk('negotiator') ? 0.1 : 0) - g.character.special.CHA * 0.01;
      const power = g.flags.power ?? 'dark';
      if (power === 'dark' || power === 'stolen') m *= 1.2;
      if (power === 'restored' || power === 'shared') m *= 0.92;
      if (g.rep.obshchina >= 25) m *= 0.92;
      if (g.rep.obshchina <= -25) m *= 1.25;
      if (d.cat === 'electronics' || d.cat === 'component') {
        if (g.flags.complexCut) m *= 1.35;
        // Эйдос отсылает детали втридорога — или с дисконтом, в зависимости от того, как вы себя вели
        if (g.rep.eidos >= 25) m *= 0.9;
        if (g.rep.eidos <= -25) m *= 1.15;
      }
    } else m = 0.35 + barter / 340 + (g.hasPerk('manipulator') ? 0.15 : 0);
    return Math.max(1, Math.round(d.value * m));
  },
  serviceMult: () => {
    const g = get();
    return buyMultiplier({
      barter: g.skill('barter'),
      cha: g.character.special.CHA,
      hasNegotiator: g.hasPerk('negotiator'),
      repObshchina: g.rep.obshchina,
      repEidos: g.rep.eidos,
      power: (g.flags.power ?? 'dark') as string,
      complexCut: !!g.flags.complexCut,
    });
  },
  paySleep: () => {
    const g = get();
    const cost = sleepCost(g.serviceMult());
    if (g.credits < cost) { g.notify(`Не хватает кредитов — ночёвка ${cost} кр.`, 'bad'); return false; }
    // В бою спать нельзя — но уже проверяется в engine.sleep; здесь тоже предупредим
    g.removeItem('credits', cost);
    // тот же эффект, что у engine.sleep, но без проверки threat — торговец гарантирует безопасность
    set((s) => ({ credits: s.credits, time: (s.time + 480) % 1440, hunger: Math.min(100, s.hunger + 8), thirst: Math.min(100, s.thirst + 10), hp: get().maxHp(), stamina: 100 }));
    try { (globalThis as any).__archon?.engine && ((globalThis as any).__archon.engine.stamina = 100); } catch {}
    g.notify(`Вы переночевали в комнате над лавкой. −${cost} кр. Здоровье восстановлено.`, 'good');
    return true;
  },
  scrubRad: () => {
    const g = get();
    if (g.rad <= 0) { g.notify('Вы чисты — дезактивация не нужна', 'info'); return false; }
    const cost = radScrubCost(g.serviceMult());
    if (g.credits < cost) { g.notify(`Не хватает кредитов — дезактивация ${cost} кр.`, 'bad'); return false; }
    g.removeItem('credits', cost);
    set({ rad: 0 });
    g.notify(`Медик провёл полную дезактивацию. −${cost} кр. Радиация 0.`, 'good');
    return true;
  },
  trainSkill: (k) => {
    const g = get();
    const cur = g.character.invested[k] || 0;
    const cap = skillCap(g.character.perks);
    if (g.skill(k) >= cap) { g.notify(cap === 80 ? 'Предел 80 — нужен перк «Мастер своего дела»' : 'Навык на максимуме', 'bad'); return false; }
    const cost = trainCost(cur, g.serviceMult());
    if (g.credits < cost) { g.notify(`Не хватает кредитов — обучение ${cost} кр.`, 'bad'); return false; }
    g.removeItem('credits', cost);
    const c = { ...g.character, invested: { ...g.character.invested, [k]: cur + 1 } };
    set({ character: c });
    const name = SKILLS.find((s) => s.key === k)?.name ?? k;
    g.notify(`${name} +1 ранг (оплачено ${cost} кр.)`, 'good');
    g.giveXp(4, 'обучение');
    return true;
  },
  traderRepair: (id) => {
    const g = get();
    const d = g.durability[id] ?? 100;
    if (d >= 100) { g.notify('Оружие в отличном состоянии', 'info'); return false; }
    const cost = repairCreditCost(d, g.serviceMult());
    if (cost <= 0) return false;
    if (g.credits < cost) { g.notify(`Не хватает кредитов — ремонт ${cost} кр.`, 'bad'); return false; }
    g.removeItem('credits', cost);
    set((st) => ({ durability: { ...st.durability, [id]: 100 } }));
    g.notify(`Оружие отремонтировано за ${cost} кр.`, 'good');
    g.giveXp(4, 'ремонт у торговца');
    return true;
  },
  genProcQuest: (origin, template) => {
    const g = get();
    // лимит: не более 3 активных процедурок одновременно
    const activeProc = Object.keys(g.quests).filter((id) => id.startsWith('proc_') && g.quests[id].status === 'active').length;
    if (activeProc >= 3) { g.notify('Сначала заверши текущие поручения — у доски и так тесно', 'bad'); return null; }
    const rng = mulberry32(hashInt(Math.round(origin.x), Math.round(origin.z), template === 'hack' ? 92 : template === 'fetch' ? 77 : 61));
    const tname = pick(rng, PROC_TITLES[template]);
    const angle = rng() * Math.PI * 2, dist = 40 + hashInt(Math.round(origin.x), Math.round(origin.z), 17) % 90;
    const tx = Math.round(origin.x + Math.cos(angle) * dist), tz = Math.round(origin.z + Math.sin(angle) * dist);
    const worldDist = Math.hypot(origin.x, origin.z);
    const diff = Math.min(65, 20 + Math.floor(worldDist / 6) + (template === 'hack' ? 8 : 0));
    const desc = template === 'clear' ? `Зачистить точку (${tx}, ${tz}) от мародёров.` : template === 'fetch' ? `Принести ящик из точки (${tx}, ${tz}).` : `Взломать терминал в точке (${tx}, ${tz}), сложность ${diff}.`;
    const reward: { id: string; qty: number }[] = template === 'hack' ? [{ id: 'circuit', qty: 2 }, { id: 'credits', qty: 60 }] : template === 'fetch' ? [{ id: 'scrap_metal', qty: 6 }] : [{ id: 'ammo_545', qty: 18 }];
    const id = `proc_${hashInt(Math.round(origin.x), Math.round(origin.z), 92) % 10000}_${template}`;
    if (g.quests[id]) { g.notify('Это поручение уже в журнале', 'info'); return id; }
    const def: ProcDef = { id, template, title: tname, desc, target: { x: tx, z: tz, label: tname.split(':')[0] ?? tname, kind: 'side' }, reward, diff };
    set((s) => ({ procQuests: { ...s.procQuests, [id]: def } }));
    get().startQuest(id, `${tname} — ${desc} Награда: ${reward.map((r) => r.id).join(', ')}`);
    return id;
  },
  tickProcQuests: (px, pz) => {
    const g = get();
    for (const [id, q] of Object.entries(g.quests)) {
      if (!id.startsWith('proc_') || q.status !== 'active') continue;
      const def = g.procQuests[id]; if (!def) continue;
      const d = Math.hypot(px - def.target.x, pz - def.target.z);
      if (d < 14) {
        for (const r of def.reward) g.addItem(r.id, r.qty);
        g.finishQuest(id, 'done', def.template, `Выполнено: ${def.title}`);
        g.giveXp(40, 'поручение');
      }
    }
  },
}));

// ---- HUD store (частые обновления из движка, отдельно от тяжёлых меню) ----
export interface HudTarget { x: number; y: number; name: string; hp: number; chance: number }
/** Вид попадания — от него зависит цвет и форма хитмаркера. */
export type HitKind = 'hit' | 'head' | 'kill' | 'armor';

export interface Hud {
  mag: number; reserve: number; weapon: string; interact: string | null; interactLocked: boolean; threat: number; aim: boolean;
  yaw: number; px: number; pz: number; py: number; tactical: boolean; ap: number; maxAp: number; phase: 'player' | 'enemy';
  targets: HudTarget[]; locked: boolean; hitMark: number; /** what the last shot did: plain hit, head, kill or armour */ hitKind: HitKind; critical: boolean; reloading: boolean; flash: boolean; area: string; markers: { x: number; z: number; label: string; kind: string }[];
  enemies: { x: number; z: number }[]; fps: number; chunks: number; bodies: number; backend: string; held: string | null; speed: number; hurt: number; contextLost: boolean;
  stamina: number; awareness: number; hurtDir: number | null;
  /** Рентгены в секунду в текущей точке (0 — чисто); для дозиметра HUD. */
  radRate: number;
  /** Тактика: «внимание на мишень» активно для следующего выстрела. */
  focus: boolean;
  /** Тактика: овервотч активен во время хода противников. */
  overwatch: boolean;
  covers: { x: number; z: number }[];
}
export const useHud = create<Hud>(() => ({
  mag: 0, reserve: 0, weapon: '', interact: null, interactLocked: false, threat: 0, aim: false, yaw: 0, px: 0, pz: 0, py: 0, tactical: false, ap: 0,
  maxAp: 0, phase: 'player', targets: [], locked: false, hitMark: 0, hitKind: 'hit', critical: false, reloading: false, flash: false, area: '', markers: [], enemies: [], fps: 0, chunks: 0, bodies: 0,
  backend: 'WebGL2', held: null, speed: 0, hurt: 0, contextLost: false, stamina: 100, awareness: 0, hurtDir: null, radRate: 0, focus: false, overwatch: false, covers: [],
}));

export const isUiOpen = () => {
  const u = useGame.getState().ui;
  return !!(u.panel || u.dialogue || u.terminal || u.loot || u.trade || u.lock || u.craft || u.dead);
};
export { SPECIAL_KEYS };
