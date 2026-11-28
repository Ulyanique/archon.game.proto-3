import { fbm, hash2, hashInt, lerp, mulberry32, pick, smoothstep } from './noise';
import { pickArchetype, settlementName, fillArchetype, type ArchetypeId } from './settlements';

export const CHUNK = 64;
export const SEG = 32;
export const CELL = 360; // ячейка поселений
export const LCELL = 900; // ячейка ориентиров-мегаструктур

export type Side = 'px' | 'nx' | 'pz' | 'nz';
export interface GapSpec { side: Side; off: number; w: number; h: number; kind: 'open' | 'door' | 'weak' | 'hidden'; id?: string; hp?: number }
export interface BuildingSpec {
  id: string; kind: 'hall' | 'shop' | 'workshop' | 'house' | 'clinic' | 'storage' | 'bunker' | 'ruin' | 'vault';
  name: string; x: number; z: number; w: number; d: number; h: number; gaps: GapSpec[]; rot?: number;
}
export interface NpcSpec {
  id: string; name: string; role: string; x: number; z: number; dialogue: string;
  trader?: 'general' | 'medical'; look: { cloth: number; skin: number; robot?: boolean }; faction?: string;
}
export interface ContainerSpec { id: string; name: string; x: number; z: number; ry: number; lock: number; loot: { id: string; qty: number }[]; corpse?: boolean }
export interface TerminalSpec { id: string; x: number; z: number; ry: number; content: string }
export interface PropSpec { id: string; kind: 'crate' | 'crateHeavy' | 'barrel' | 'barrelExp' | 'beam'; x: number; z: number; y?: number; ry: number }
export interface EnemySpec { id: string; type: 'drone' | 'raider' | 'heavy' | 'turret'; x: number; z: number; y?: number; patrol: number }
export interface ExtraSpec {
  id: string; kind: 'generator' | 'bed' | 'medstation' | 'vending' | 'workbench' | 'radio' | 'sign' | 'breaker' | 'table' | 'counter' | 'lamp' | 'crateStatic' | 'antenna' | 'laundry' | 'cable' | 'fence' | 'trash' | 'bench' | 'shelf' | 'wreck' | 'mailbox' | 'satdish';
  x: number; z: number; ry: number; text?: string; sx?: number; sy?: number; sz?: number; wreck?: 'van' | 'truck' | 'car';
}
export interface Area {
  id: string; name: string; kind: 'settlement' | 'bunker' | 'ruin' | 'vault'; x: number; z: number; y: number;
  radius: number; flat: number; fade: number; start?: boolean; powered: boolean;
  /** Архетип процедурного поселения; у рукописных областей отсутствует. */
  archetype?: ArchetypeId;
  buildings: BuildingSpec[]; npcs: NpcSpec[]; lamps: { x: number; z: number }[]; containers: ContainerSpec[];
  terminals: TerminalSpec[]; props: PropSpec[]; enemies: EnemySpec[]; extras: ExtraSpec[];
}
export interface DecorSpec { t: 'rock' | 'pylon' | 'pod' | 'slab' | 'pipe' | 'tree' | 'bush' | 'debris'; x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; solid: boolean }
export interface ChunkSpec {
  cx: number; cz: number; decor: DecorSpec[]; props: PropSpec[]; enemies: EnemySpec[]; containers: ContainerSpec[];
  terminals: TerminalSpec[]; extras: ExtraSpec[]; buildings: BuildingSpec[]; npcs: NpcSpec[]; lamps: { x: number; z: number }[];
  areaNames: string[];
}
export interface LandmarkSpec { x: number; z: number; type: number; seed: number; r: number; h: number }

// ---------- Высота ----------
function rawHeight(x: number, z: number): number {
  const m = Math.max(0, fbm(x * 0.0016 + 50, z * 0.0016 - 20, 3) - 0.1);
  return 26 * fbm(x * 0.005, z * 0.005, 4) + 3.2 * fbm(x * 0.03 + 9, z * 0.03, 3) + 130 * m * m + 1.2 * fbm(x * 0.15, z * 0.15, 2);
}

const LOOT_POOL = ['scrap_metal', 'wire', 'ammo_9mm', 'ammo_545', 'ammo_12g', 'ammo_762', 'energy_cell', 'medkit', 'bandage', 'ration', 'water', 'circuit', 'stim', 'canned', 'credits'];

export function lootFor(rng: () => number, tier: number) {
  const out: { id: string; qty: number }[] = [];
  const n = 1 + Math.floor(rng() * (2 + tier));
  for (let i = 0; i < n; i++) {
    const id = pick(rng, LOOT_POOL);
    const qty = id === 'credits' ? 10 + Math.floor(rng() * 40 * (1 + tier)) : id.startsWith('ammo') || id === 'energy_cell' ? 6 + Math.floor(rng() * 14) : 1 + Math.floor(rng() * 2);
    out.push({ id, qty });
  }
  if (rng() < 0.08 + tier * 0.03) out.push({ id: pick(rng, ['pistol_r9', 'wrench', 'grenade', 'jacket', 'toolkit', 'multitool', 'lockpicks']), qty: 1 });
  return out;
}

// ---------- Области (поселения, бункеры, руины) ----------
const FIXED: Area[] = [];
function mkArea(p: Partial<Area> & { id: string; name: string; kind: Area['kind']; x: number; z: number }): Area {
  const a: Area = {
    radius: 60, flat: 40, fade: 80, powered: true, y: 0, buildings: [], npcs: [], lamps: [], containers: [], terminals: [],
    props: [], enemies: [], extras: [], ...p,
  };
  a.y = rawHeight(a.x, a.z);
  return a;
}

function buildStart() {
  const s = mkArea({ id: 'tihiy_shlyuz', name: 'Тихий Шлюз', kind: 'settlement', x: 0, z: -90, radius: 72, flat: 55, fade: 105, start: true, powered: false });
  // Здания теперь с разными footprint: часть Г-образные через два бокса, часть с пристройками
  // Главный принцип: не сетка, а двор + улица. Разворот к центру площади (0,-85)
  const B = (id: string, kind: BuildingSpec['kind'], name: string, x: number, z: number, w: number, d: number, h: number, side: Side, rot = 0, gapKind: GapSpec['kind'] = 'open') =>
    s.buildings.push({ id, kind, name, x, z, w, d, h, gaps: [{ side, off: 0, w: 2.4, h: 2.7, kind: gapKind }], ...(rot ? { rot } : {}) } as any);
  B('start_hall', 'hall', 'Зал Совета', -21, -99, 13, 10, 4.6, 'px', 0.12);
  B('start_shop', 'shop', 'Лавка Зиновия', 22, -102, 11, 8.5, 3.8, 'nx', -0.18);
  B('start_work', 'workshop', 'Мастерская', 1, -62, 13, 9.5, 4.4, 'nz', 0.08);
  B('start_house', 'house', 'Общежитие', -26, -68, 10, 9, 3.6, 'px', -0.22);
  B('start_clinic', 'clinic', 'Медпункт', 25, -68, 9, 9, 3.5, 'nx', 0.15);
  // Дополнительные пристройки, сараи, навесы — ломают «коробки в ряд»
  B('shed_1', 'storage', 'Сарай', -12, -108, 5, 4, 2.6, 'pz', 0.3);
  B('shed_2', 'storage', 'Склад', 12, -58, 6, 4.5, 2.8, 'pz', -0.25);
  // двери с петлями — вход в интерьер (не просто проём)
  const hall = s.buildings.find(b => b.id === 'start_hall')!; hall.gaps[0].kind = 'door'; (hall.gaps[0] as any).id = 'door_hall';
  const work = s.buildings.find(b => b.id === 'start_work')!; work.gaps[0].kind = 'door'; (work.gaps[0] as any).id = 'door_work';
  // Заборы/стены как декор вокруг
  s.extras.push({ id: 'fence_1', kind: 'fence', x: -8, z: -75, ry: 0.2, sx: 18, sz: 1 } as any);
  s.extras.push({ id: 'fence_2', kind: 'fence', x: 8, z: -88, ry: 1.4, sx: 14, sz: 1 } as any);
  const N = (id: string, name: string, role: string, x: number, z: number, dialogue: string, cloth: number, extra: Partial<NpcSpec> = {}) =>
    s.npcs.push({ id, name, role, x, z, dialogue, look: { cloth, skin: 0xc9a58a }, ...extra });
  N('npc_ignat', 'Игнат Баев', 'Староста', -18, -101, 'ignat', 0x5a4a38, { faction: 'obshchina' });
  N('npc_zinovy', 'Зиновий', 'Торговец', 22, -99.5, 'zinovy', 0x6a3a2a, { trader: 'general' });
  N('npc_tikhon', 'Тихон Гаечный', 'Механик', -2, -64, 'tikhon', 0x38505a);
  N('npc_mira', 'Мира', 'Следопыт-техник', -21, -68.5, 'mira', 0x2f3b36, { faction: 'none' });
  N('npc_leya', 'Лея Ковач', 'Врач', 22, -68, 'leya', 0xb0b0a8, { trader: 'medical' });
  N('npc_foma', 'Фома-Бродяга', 'Бродяга', 7, -83, 'foma', 0x4a4a30);
  N('npc_grom', 'Охранник Гром', 'Охрана', 4, -52, 'grom', 0x3a4a3a, { faction: 'obshchina' });
  N('npc_cleaner', 'Чистюля-3', 'Робот-уборщик', -8, -84, 'cleaner', 0xb08a30, { look: { cloth: 0xb08a30, skin: 0x777777, robot: true } });
  N('npc_om', 'Брат Ом', 'Адепт Свёртки', -11, -92, 'om', 0x7a2430);
  N('npc_lenz', 'Куратор Ленц', 'Агент «Эйдос»', 14, -58, 'lenz', 0x20262a, { faction: 'eidos' });
  s.lamps.push({ x: -9, z: -80 }, { x: 9, z: -80 }, { x: -9, z: -101 }, { x: 9, z: -101 }, { x: 0, z: -56 }, { x: 0, z: -78 }, { x: -18, z: -108 }, { x: 14, z: -110 });
  // деревья вокруг Тихого Шлюза — не мёртвый мир, а живой
  s.extras.push({ id: 'tree_t0', kind: 'bench', x: -4, z: -82, ry: 0.2 } as any); // заглушка, реальные деревья — через decor
  // растительность через decor будет добавлена в chunkSpec: отдельные деревья
  s.extras.push(
    { id: 'gen_main', kind: 'generator', x: 0, z: -92, ry: 0 },
    { id: 'radio_1', kind: 'radio', x: 6, z: -96, ry: 0.4 },
    { id: 'sign_welcome', kind: 'sign', x: -4, z: -49, ry: 0.2, text: 'ТИХИЙ ШЛЮЗ. НАСЕЛЕНИЕ: 41 (ПРИБЛИЗИТЕЛЬНО). ЭЛЕКТРИЧЕСТВО: ПО ВОЗМОЖНОСТИ. ВЕЖЛИВОСТЬ: ОБЯЗАТЕЛЬНО.' },
    { id: 'bed_1', kind: 'bed', x: -26.4, z: -73, ry: 0 }, { id: 'bed_2', kind: 'bed', x: -26.4, z: -67, ry: 0 },
    { id: 'med_1', kind: 'medstation', x: 26.2, z: -73, ry: Math.PI / 2 },
    { id: 'vend_1', kind: 'vending', x: 15.2, z: -102, ry: Math.PI / 2 },
    { id: 'wb_1', kind: 'workbench', x: 4, z: -62, ry: Math.PI },
    { id: 'tbl_hall', kind: 'table', x: -24, z: -98, ry: 0, sx: 4, sy: 0.9, sz: 1.4 },
    { id: 'cnt_shop', kind: 'counter', x: 22, z: -97, ry: 0, sx: 5.2, sy: 1.1, sz: 0.9 },
    // мебель/двери/мусор: детализация интерьеров
    { id: 'bench_hall', kind: 'bench', x: -22, z: -101, ry: 0.1 } as any,
    { id: 'shelf_shop', kind: 'shelf', x: 24, z: -99, ry: Math.PI / 2 } as any,
    { id: 'trash_1', kind: 'trash', x: -8, z: -95, ry: 0.5 } as any,
    { id: 'trash_2', kind: 'trash', x: 18, z: -82, ry: 1.0 } as any,
    { id: 'trash_3', kind: 'trash', x: -14, z: -60, ry: 0.2 } as any,
    // брошенная техника — storytelling, остовы из примитивов
    { id: 'wreck_van', kind: 'wreck', x: -14, z: -115, ry: 0.4, wreck: 'van' } as any,
    { id: 'wreck_truck', kind: 'wreck', x: 18, z: -118, ry: -0.6, wreck: 'truck' } as any,
    { id: 'wreck_car', kind: 'wreck', x: 6, z: -48, ry: 1.9, wreck: 'car' } as any,
    { id: 'mail_1', kind: 'mailbox', x: -25, z: -71, ry: 0.2 } as any,
    { id: 'dish_1', kind: 'satdish', x: -28, z: -64, ry: 0 } as any,
    // центр площади — рынок + хлам, чтобы не было пусто как на скрине
    { id: 'stall_1', kind: 'table', x: -1, z: -78, ry: 0.15, sx: 2.2, sy: 0.9, sz: 0.9 } as any,
    { id: 'stall_2', kind: 'table', x: 3, z: -84, ry: -0.3, sx: 2.0, sy: 0.9, sz: 0.9 } as any,
    { id: 'market_crate1', kind: 'crateStatic', x: -2.8, z: -76.5, ry: 0.6 } as any,
    { id: 'market_crate2', kind: 'crateStatic', x: 4.5, z: -82.5, ry: -0.4 } as any,
    { id: 'barrel_m1', kind: 'crateStatic', x: -5, z: -81, ry: 0.4 } as any,
    { id: 'barrel_m2', kind: 'crateStatic', x: 7, z: -79, ry: -0.2 } as any,
    { id: 'pallet_center', kind: 'crateStatic', x: 0.2, z: -80.5, ry: 0.2 } as any,
    { id: 'trash_center', kind: 'trash', x: 9, z: -77, ry: 0.8 } as any,
    { id: 'barrels_fence', kind: 'crateStatic', x: -12, z: -88, ry: 0 } as any,
  );
  s.terminals.push(
    { id: 'term_journal', x: -20.4, z: -73.2, ry: Math.PI, content: 'journal' },
    { id: 'term_gen', x: 3, z: -89, ry: -Math.PI / 2, content: 'generator' },
    { id: 'term_hall', x: -25.5, z: -102, ry: 0, content: 'hall' },
  );
  s.containers.push(
    { id: 'loc_house', name: 'Шкафчик', x: -20.5, z: -66.5, ry: Math.PI, lock: 0, loot: [{ id: 'ration', qty: 2 }, { id: 'bandage', qty: 2 }, { id: 'ammo_9mm', qty: 12 }] },
    { id: 'loc_work', name: 'Ящик с деталями', x: -5.5, z: -62, ry: Math.PI, lock: 30, loot: [{ id: 'circuit', qty: 2 }, { id: 'wire', qty: 4 }, { id: 'scrap_metal', qty: 6 }, { id: 'lockpicks', qty: 1 }] },
    { id: 'loc_shop', name: 'Сейф Зиновия', x: 24, z: -101, ry: 0, lock: 55, loot: [{ id: 'credits', qty: 150 }, { id: 'carbine_bee', qty: 1 }, { id: 'ammo_545', qty: 30 }] },
  );
  s.props.push(
    { id: 's_c1', kind: 'crate', x: 5, z: -70, ry: 0.2 }, { id: 's_c2', kind: 'crate', x: 5.2, z: -70.1, y: 1.4, ry: 0.5 },
    { id: 's_c3', kind: 'crateHeavy', x: 8, z: -66, ry: 0 }, { id: 's_b1', kind: 'barrel', x: -6, z: -60, ry: 0 },
    { id: 's_b2', kind: 'barrel', x: -6.7, z: -60.3, ry: 0 }, { id: 's_bm', kind: 'beam', x: 10, z: -54, ry: 0.8 },
    { id: 's_c4', kind: 'crate', x: -3, z: -42, ry: 0.1 }, { id: 's_c5', kind: 'crate', x: -3, z: -42, y: 1.3, ry: 0.3 }, { id: 's_c6', kind: 'crate', x: -2.2, z: -42, y: 2.2, ry: 0.0 },
    { id: 's_bx', kind: 'barrelExp', x: 12, z: -78, ry: 0 },
  );
  FIXED.push(s);

  // Подстанция Ω-3 (закрытый комплекс)
  const b = mkArea({ id: 'omega3', name: 'Подстанция Ω-3', kind: 'bunker', x: 150, z: -170, radius: 45, flat: 32, fade: 58, powered: true });
  b.buildings.push({
    id: 'bunker_main', kind: 'bunker', name: 'Подстанция', x: 150, z: -170, w: 16, d: 12, h: 5.5,
    gaps: [{ side: 'pz', off: 0, w: 3.2, h: 3.2, kind: 'door', id: 'door_bunker', hp: 260 }, { side: 'px', off: 3, w: 3, h: 2.8, kind: 'weak', id: 'wall_weak', hp: 90 }],
  });
  b.terminals.push({ id: 'term_door', x: 145.5, z: -161.6, ry: 0, content: 'bunker_door' }, { id: 'term_core', x: 150, z: -174.5, ry: 0, content: 'bunker_core' });
  b.extras.push({ id: 'sw_turrets', kind: 'breaker', x: 156.8, z: -174, ry: -Math.PI / 2 }, { id: 'sign_omega', kind: 'sign', x: 141, z: -160, ry: 0.3, text: 'ПОДСТАНЦИЯ Ω-3. ПОСТОРОННИМ ВХОД ЗАПРЕЩЁН. ПОСТОРОННИМ ТАКЖЕ ЗАПРЕЩЕНО ОБИЖАТЬСЯ. ТУРЕЛИ ИСПОЛНЯЮТ ИНСТРУКЦИЮ БУКВАЛЬНО.' });
  b.containers.push({ id: 'loc_bunker', name: 'Служебный шкаф', x: 144, z: -176, ry: 0, lock: 0, loot: [{ id: 'power_core', qty: 1 }, { id: 'credits', qty: 120 }, { id: 'multitool', qty: 1 }, { id: 'energy_cell', qty: 20 }] });
  b.enemies.push(
    { id: 'turret_1', type: 'turret', x: 143.5, z: -166.5, patrol: 0 }, { id: 'turret_2', type: 'turret', x: 156.5, z: -166.5, patrol: 0 },
    { id: 'drone_b1', type: 'drone', x: 138, z: -150, patrol: 12 }, { id: 'drone_b2', type: 'drone', x: 164, z: -152, patrol: 12 },
  );
  b.props.push({ id: 'bx_1', kind: 'barrelExp', x: 134, z: -158, ry: 0 }, { id: 'bx_2', kind: 'barrelExp', x: 135.7, z: -157, ry: 0 }, { id: 'bx_3', kind: 'barrelExp', x: 134.8, z: -159.7, ry: 0 }, { id: 'bx_c', kind: 'crate', x: 153, z: -158, ry: 0.4 });
  b.lamps.push({ x: 141, z: -161 }, { x: 159, z: -161 });
  FIXED.push(b);

  // Развалины склада
  const r = mkArea({ id: 'ruin_depot', name: 'Развалины склада', kind: 'ruin', x: -85, z: -185, radius: 38, flat: 26, fade: 48, powered: false });
  r.buildings.push({ id: 'ruin_main', kind: 'ruin', name: 'Склад', x: -85, z: -185, w: 14, d: 10, h: 2.6, gaps: [{ side: 'pz', off: 0, w: 5, h: 2.6, kind: 'open' }] });
  r.containers.push(
    { id: 'corpse_courier', name: 'Тело курьера', x: -88, z: -186, ry: 0.5, lock: 0, corpse: true, loot: [{ id: 'keycard', qty: 1 }, { id: 'data_shard', qty: 1 }, { id: 'ammo_9mm', qty: 8 }] },
    { id: 'loc_ruin', name: 'Заваренный ящик', x: -79.5, z: -189, ry: Math.PI, lock: 40, loot: [{ id: 'relay_unit', qty: 1 }, { id: 'credits', qty: 40 }] },
  );
  r.terminals.push({ id: 'term_ruin', x: -91, z: -189, ry: 0, content: 'ruin' });
  r.enemies.push({ id: 'raider_r1', type: 'raider', x: -70, z: -175, patrol: 8 }, { id: 'raider_r2', type: 'raider', x: -100, z: -178, patrol: 8 });
  r.props.push({ id: 'r_c1', kind: 'crate', x: -80, z: -181, ry: 0.3 }, { id: 'r_b1', kind: 'barrel', x: -92, z: -181, ry: 0 });
  FIXED.push(r);

  // Скрытое хранилище
  const v = mkArea({ id: 'vault_echo', name: 'Хранилище «Эхо»', kind: 'vault', x: -130, z: 80, radius: 26, flat: 18, fade: 36, powered: false });
  v.buildings.push({ id: 'vault_main', kind: 'vault', name: 'Хранилище', x: -130, z: 80, w: 8, d: 8, h: 3.2, gaps: [{ side: 'nx', off: 0, w: 2.2, h: 2.6, kind: 'hidden', id: 'door_hidden' }] });
  v.terminals.push({ id: 'term_archive', x: -132, z: 80, ry: Math.PI / 2, content: 'archive' });
  v.containers.push({ id: 'loc_vault', name: 'Контейнер «Эхо»', x: -127, z: 83, ry: Math.PI, lock: 0, loot: [{ id: 'archon_fragment', qty: 1 }, { id: 'techsuit', qty: 1 }, { id: 'rifle_needle', qty: 1 }, { id: 'ammo_762', qty: 15 }] });
  v.extras.push({ id: 'sign_vault', kind: 'sign', x: -139, z: 74, ry: 0.5, text: 'На бетоне нацарапано: «ОНИ ЗДЕСЬ УЖЕ БЫЛИ. ПРОВЕРЬ СТЕНУ — ТУ, ЧТО СЛИШКОМ РОВНАЯ.»' });
  FIXED.push(v);
}
buildStart();

const genCache = new Map<string, Area | null>();
function genArea(i: number, j: number): Area | null {
  const key = i + ',' + j;
  if (genCache.has(key)) return genCache.get(key)!;
  let res: Area | null = null;
  const inStart = i >= -1 && i <= 0 && j >= -1 && j <= 0;
  if (!inStart && hash2(i, j, 5) < 0.55) {
    const rng = mulberry32(hashInt(i, j, 77));
    const x = i * CELL + CELL / 2 + (rng() - 0.5) * 120, z = j * CELL + CELL / 2 + (rng() - 0.5) * 120;
    const id = 'gen_' + key;
    const archetype = pickArchetype(rng());
    const a = mkArea({ id, name: settlementName(archetype, rng), kind: 'settlement', x, z, radius: 52, flat: 40, fade: 78, powered: true });
    fillArchetype(a, archetype, rng, lootFor);
    res = a;
  }
  genCache.set(key, res);
  return res;
}

export function areasNear(x: number, z: number, range = 1): Area[] {
  const out: Area[] = [...FIXED];
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  for (let di = -range; di <= range; di++) for (let dj = -range; dj <= range; dj++) {
    const a = genArea(i + di, j + dj);
    if (a) out.push(a);
  }
  return out;
}
export const startArea = () => FIXED[0];
export function allKnownAreas(): Area[] { return FIXED; }

// ---------- Ориентиры ----------
const lmCache = new Map<string, LandmarkSpec | null>();
export function landmarkAt(i: number, j: number): LandmarkSpec | null {
  const key = i + ',' + j;
  if (lmCache.has(key)) return lmCache.get(key)!;
  let r: LandmarkSpec | null = null;
  if (!(i >= -1 && i <= 0 && j >= -1 && j <= 0) && hash2(i, j, 21) < 0.72) {
    const rng = mulberry32(hashInt(i, j, 31));
    const type = Math.floor(rng() * 5);
    r = { x: i * LCELL + 150 + rng() * (LCELL - 300), z: j * LCELL + 150 + rng() * (LCELL - 300), type, seed: hashInt(i, j, 4), r: 14 + rng() * 14, h: 120 + rng() * 220 };
  }
  lmCache.set(key, r);
  return r;
}

// ---------- Итоговая высота ----------
export function heightAt(x: number, z: number): number {
  let h = rawHeight(x, z);
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  const apply = (sx: number, sz: number, sy: number, flat: number, fade: number) => {
    const dx = x - sx, dz = z - sz;
    if (Math.abs(dx) > fade || Math.abs(dz) > fade) return;
    const d = Math.hypot(dx, dz);
    if (d >= fade) return;
    h = lerp(h, sy, 1 - smoothstep(flat, fade, d));
  };
  for (const a of FIXED) apply(a.x, a.z, a.y, a.flat, a.fade);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const a = genArea(i + di, j + dj);
    if (a) apply(a.x, a.z, a.y, a.flat, a.fade);
  }
  const li = Math.floor(x / LCELL), lj = Math.floor(z / LCELL);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const l = landmarkAt(li + di, lj + dj);
    if (l) apply(l.x, l.z, rawHeight(l.x, l.z), l.r + 6, l.r + 40);
  }
  return h;
}

export function chunkHeightGrid(cx: number, cz: number): Float32Array {
  const n = SEG + 3, step = CHUNK / SEG;
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[j * n + i] = heightAt(cx * CHUNK + (i - 1) * step, cz * CHUNK + (j - 1) * step);
  return out;
}

const inChunk = (x: number, z: number, cx: number, cz: number) => x >= cx * CHUNK && x < (cx + 1) * CHUNK && z >= cz * CHUNK && z < (cz + 1) * CHUNK;

// ---------- Спецификация чанка ----------
export function chunkSpec(cx: number, cz: number): ChunkSpec {
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const rng = mulberry32(hashInt(cx, cz, 99));
  const spec: ChunkSpec = { cx, cz, decor: [], props: [], enemies: [], containers: [], terminals: [], extras: [], buildings: [], npcs: [], lamps: [], areaNames: [] };
  const areas = areasNear(x0 + CHUNK / 2, z0 + CHUNK / 2, 1);
  const f = <T extends { x: number; z: number }>(arr: T[]) => arr.filter((o) => inChunk(o.x, o.z, cx, cz));
  for (const a of areas) {
    if (Math.hypot(a.x - (x0 + 32), a.z - (z0 + 32)) < a.radius + 60) spec.areaNames.push(a.id);
    spec.buildings.push(...f(a.buildings)); spec.npcs.push(...f(a.npcs)); spec.lamps.push(...f(a.lamps));
    spec.containers.push(...f(a.containers)); spec.terminals.push(...f(a.terminals)); spec.props.push(...f(a.props));
    spec.enemies.push(...f(a.enemies)); spec.extras.push(...f(a.extras));
  }
  const nearArea = (x: number, z: number, m: number) => areas.some((a) => Math.hypot(a.x - x, a.z - z) < a.radius + m);
  const dist = Math.hypot(cx, cz);

  const R = () => ({ x: x0 + rng() * CHUNK, z: z0 + rng() * CHUNK });
  const nRocks = 3 + Math.floor(rng() * 7);
  for (let k = 0; k < nRocks; k++) {
    const { x, z } = R();
    if (nearArea(x, z, 6)) continue;
    const s = 0.5 + Math.pow(rng(), 2) * 3.6;
    spec.decor.push({ t: 'rock', x, y: heightAt(x, z), z, sx: s * (0.8 + rng() * 0.6), sy: s * (0.5 + rng() * 0.5), sz: s * (0.8 + rng() * 0.6), ry: rng() * 6.28, solid: s > 1.2 });
  }
  if (rng() < 0.35) {
    const { x, z } = R();
    if (!nearArea(x, z, 8)) spec.decor.push({ t: 'pylon', x, y: heightAt(x, z) - 0.5, z, sx: 0.6 + rng() * 0.7, sy: 8 + rng() * 14, sz: 0.6 + rng() * 0.7, ry: rng() * 3, solid: true });
  }
  if (rng() < 0.3) {
    const { x, z } = R();
    if (!nearArea(x, z, 10)) for (let k = 0; k < 1 + Math.floor(rng() * 3); k++) {
      const px = x + (rng() - 0.5) * 12, pz = z + (rng() - 0.5) * 12;
      spec.decor.push({ t: 'slab', x: px, y: heightAt(px, pz), z: pz, sx: 3 + rng() * 5, sy: 1.5 + rng() * 3.5, sz: 0.5, ry: rng() * 6.28, solid: true });
    }
  }
  if (rng() < 0.28) {
    const { x, z } = R();
    if (!nearArea(x, z, 8)) for (let k = 0; k < 3 + Math.floor(rng() * 4); k++) {
      const px = x + (rng() - 0.5) * 8, pz = z + (rng() - 0.5) * 8;
      const s = 0.5 + rng() * 1.1;
      spec.decor.push({ t: 'pod', x: px, y: heightAt(px, pz) + s * 0.3, z: pz, sx: s, sy: s * 1.4, sz: s, ry: rng() * 6, solid: false });
    }
  }
  // AAA растительность: лес биомом + поляна — плотность в 2× выше, кластеры, не одиночки
  const forestN = fbm(x0 * 0.008, z0 * 0.008, 2) * 0.5 + 0.5;
  const baseCount = nearArea(x0 + 32, z0 + 32, 32) ? 6 : 8 + Math.floor(forestN * 6); // 8..14
  for (let k = 0; k < baseCount; k++) {
    const x = x0 + rng() * CHUNK, z = z0 + rng() * CHUNK;
    const s = 0.75 + rng() * 0.9;
    if (nearArea(x, z, 6) && rng() < 0.35) continue; // в городе реже, но не исчезает
    const t: DecorSpec['t'] = rng() < 0.52 ? 'tree' : 'bush';
    spec.decor.push({ t, x, y: heightAt(x, z), z, sx: s, sy: s, sz: s, ry: rng() * 6.28, solid: t === 'tree' });
    // кластер — вокруг дерева 1-2 куста
    if (t === 'tree' && rng() < 0.45) {
      for (let j = 0; j < 1 + Math.floor(rng() * 2); j++) {
        const ox = x + (rng() - 0.5) * 6, oz = z + (rng() - 0.5) * 6;
        spec.decor.push({ t: 'bush', x: ox, y: heightAt(ox, oz), z: oz, sx: 0.55 + rng() * 0.45, sy: 0.55 + rng() * 0.45, sz: 0.55 + rng() * 0.45, ry: rng() * 6.28, solid: false });
      }
    }
  }
  // AAA мусор/щебень — 18-24 мелких камня + пятна травы, всегда без физики
  for (let k = 0; k < 18 + Math.floor(rng() * 7); k++) {
    const x = x0 + rng() * CHUNK, z = z0 + rng() * CHUNK;
    const s = 0.18 + rng() * 0.30;
    spec.decor.push({ t: 'debris', x, y: heightAt(x, z) + 0.02, z, sx: s, sy: s * 0.6, sz: s, ry: rng() * 6.28, solid: false });
  }
  if (rng() < 0.14) {
    const { x, z } = R();
    if (!nearArea(x, z, 8)) spec.decor.push({ t: 'pipe', x, y: heightAt(x, z) + 0.6, z, sx: 9, sy: 1.1, sz: 1.1, ry: rng() * 3, solid: true });
  }
  if (rng() < 0.35) {
    const { x, z } = R();
    if (!nearArea(x, z, 6)) {
      const kinds: PropSpec['kind'][] = ['crate', 'crate', 'barrel', 'barrel', 'beam', 'crateHeavy', 'barrelExp'];
      const n = 1 + Math.floor(rng() * 4);
      for (let k = 0; k < n; k++) spec.props.push({ id: `p${cx}_${cz}_${k}`, kind: pick(rng, kinds), x: x + (rng() - 0.5) * 4, z: z + (rng() - 0.5) * 4, ry: rng() * 3 });
    }
  }
  if (rng() < 0.07) {
    const { x, z } = R();
    if (!nearArea(x, z, 6)) spec.containers.push({ id: `c${cx}_${cz}`, name: 'Бесхозный ящик', x, z, ry: rng() * 6, lock: rng() < 0.4 ? 20 + Math.floor(rng() * 50) : 0, loot: lootFor(rng, Math.min(3, Math.floor(dist / 8))) });
  }
  if (rng() < 0.035) {
    const { x, z } = R();
    if (!nearArea(x, z, 6)) spec.terminals.push({ id: `t${cx}_${cz}`, x, z, ry: rng() * 6, content: 'proc:' + hashInt(cx, cz, 8) });
  }
  const sd = Math.hypot(x0 + 32, z0 + 90);
  if (rng() < 0.16 && sd > 140) {
    const { x, z } = R();
    if (!nearArea(x, z, 20)) {
      const n = Math.min(4, 1 + Math.floor(rng() * (1 + dist / 6)));
      for (let k = 0; k < n; k++) {
        const roll = rng();
        const type: EnemySpec['type'] = roll < 0.55 ? 'raider' : roll < 0.9 || dist < 6 ? 'drone' : 'heavy';
        spec.enemies.push({ id: `e${cx}_${cz}_${k}`, type, x: x + (rng() - 0.5) * 8, z: z + (rng() - 0.5) * 8, patrol: 10 });
      }
    }
  }
  return spec;
}

export function areaById(id: string): Area | undefined {
  return FIXED.find((a) => a.id === id);
}

/**
 * Материал пола под точкой — для звука шагов и эффектов.
 * Внутри поселений и комплексов пол бетонный, в руинах — металл/щебень,
 * на склонах и в низинах — трава или вода. Стоит дёшево: только сравнение координат.
 */
export type Surface = 'concrete' | 'metal' | 'dirt' | 'grass' | 'water';
export function surfaceAt(x: number, z: number): Surface {
  const raw = rawHeight(x, z);
  const h = heightAt(x, z);
  // вода: низины у базового уровня рельефа
  if (h < 2.2 && Math.abs(h - raw) < 1.5) return 'water';
  for (const a of FIXED) {
    if (Math.hypot(a.x - x, a.z - z) < a.flat) {
      return a.kind === 'ruin' || a.kind === 'vault' ? 'metal' : 'concrete';
    }
  }
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const a = genArea(i + di, j + dj);
    if (a && Math.hypot(a.x - x, a.z - z) < a.flat) {
      // распаханные поля, шахтная пыль и развалины — грунт, не бетон
      return (a.archetype === 'deadnode' || a.archetype === 'farm' || a.archetype === 'mining') ? 'dirt' : 'concrete';
    }
  }
  // склоны: крутизна по конечным разностям
  const d = 1.5;
  const slope = Math.hypot(heightAt(x + d, z) - heightAt(x - d, z), heightAt(x, z + d) - heightAt(x, z - d)) / (2 * d);
  if (slope > 0.35) return 'dirt';
  return 'grass';
}
