// Архетипы процедурных поселений: пять характерных «заготовок» вместо одного
// кругового шаблона. Каждое сгенерированное поселение получает архетип по rng,
// и дальше строится по своему сценарию: состав зданий, НПС, лут, опасность.
//
// Модуль намеренно не импортирует значения из terrain.ts (только типы) —
// функции генерации получают снаружи, поэтому цикл импортов исключён.
import { pick, hashInt } from './noise';
import type { Area, BuildingSpec, Side, NpcSpec } from './terrain';

export type ArchetypeId = 'mining' | 'checkpoint' | 'farm' | 'radio' | 'deadnode';

export const ARCHETYPE_META: Record<ArchetypeId, { label: string; blurb: string; dangerous: boolean }> = {
  mining: { label: 'Шахта', blurb: 'Штрек, ремзона и вахтовый барак. Руда, провода и пыль.', dangerous: false },
  checkpoint: { label: 'Блокпост', blurb: 'Два каземата поперёк дороги и прожекторы. Своих пропускают, чужих — нет.', dangerous: false },
  farm: { label: 'Ферма', blurb: 'Амбар и грядки. Много еды, мало света, никаких вопросов.', dangerous: false },
  radio: { label: 'Радиостанция', blurb: 'Вышка и кубрик дежурного. Кто-то должен слушать эфир.', dangerous: false },
  deadnode: { label: 'Мёртвый узел', blurb: 'Развалины без жителей. Лут лучше — хозяева злее.', dangerous: true },
};

// Веса выбора архетипа (сумма = 1). «Мёртвых узлов» меньше, чем живых посёлков.
export const ARCHETYPE_WEIGHTS: readonly (readonly [ArchetypeId, number])[] = [
  ['mining', 0.22],
  ['checkpoint', 0.2],
  ['farm', 0.24],
  ['radio', 0.14],
  ['deadnode', 0.2],
];

export function pickArchetype(roll: number): ArchetypeId {
  let acc = 0;
  for (const [id, w] of ARCHETYPE_WEIGHTS) {
    acc += w;
    if (roll < acc) return id;
  }
  return ARCHETYPE_WEIGHTS[ARCHETYPE_WEIGHTS.length - 1][0];
}

const NAMES: Record<ArchetypeId, string[]> = {
  mining: ['«Террикон»', '«Гигант»', '«Бульдозер»', '«Колос»', '«Кирка»', '«Шурф-9»'],
  checkpoint: ['«Рейка»', '«Страж»', '«Перевал»', '«Стоп-кран»', '«Контроль»', '«Шлагбаум»'],
  farm: ['«Три бочки»', '«Зелёная гряда»', '«Сухая борозда»', '«Тихий амбар»', '«Первая грядка»', '«Сорок рядов»'],
  radio: ['«Дальняя волна»', '«Тишь-7»', '«Маяк Плюс»', '«Частота»', '«Северный зов»', '«Передатчик-2»'],
  deadnode: ['«Обод»', '«Безымянный»', '«Последний»', '«Нулевой»', '«Тихая полка»', '«Обратная сторона»'],
};

export function settlementName(kind: ArchetypeId, rng: () => number): string {
  const prefix: Record<ArchetypeId, string> = { mining: 'Шахта', checkpoint: 'Блокпост', farm: 'Ферма', radio: 'Радиомаяк', deadnode: 'Мёртвый узел' };
  return `${prefix[kind]} ${pick(rng, NAMES[kind])}`;
}

const PEOPLE = ['Бодрый Стёпа', 'Кира Вент', 'Лёва Клапан', 'Марфа Рельс', 'Дед Анод', 'Нина Пайка', 'Гоша Фаза', 'Ада Трос', 'Мотя Реле', 'Зоя Контур', 'Рустам Болт', 'Филин'];
const pickName = (rng: () => number) => pick(rng, PEOPLE);

export type LootFn = (rng: () => number, tier: number) => { id: string; qty: number }[];

// ---------- внутренние помощники ----------

function faceCenter(a: Area, x: number, z: number): Side {
  const dx = a.x - x, dz = a.z - z;
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'px' : 'nx') : dz > 0 ? 'pz' : 'nz';
}

function addBuilding(a: Area, kind: BuildingSpec['kind'], name: string, x: number, z: number, w: number, d: number, h: number, gapKind: 'open' | 'ruin' = 'open'): BuildingSpec {
  const side = faceCenter(a, x, z);
  const b: BuildingSpec = {
    id: `${a.id}_b${a.buildings.length}`, kind, name, x: Math.round(x), z: Math.round(z), w, d, h,
    gaps: [{ side, off: 0, w: gapKind === 'ruin' ? 4.5 : 2.4, h: 2.7, kind: 'open' }],
  };
  a.buildings.push(b);
  return b;
}

function addNpc(a: Area, rng: () => number, role: string, x: number, z: number, dialogue: string, extra: Partial<NpcSpec> = {}) {
  a.npcs.push({ id: `${a.id}_n${a.npcs.length}`, name: pickName(rng), role, x: Math.round(x), z: Math.round(z), dialogue, look: { cloth: 0x5a5a48, skin: 0xb89478 }, ...extra });
}

function addContainer(a: Area, name: string, x: number, z: number, lock: number, loot: { id: string; qty: number }[]) {
  a.containers.push({ id: `${a.id}_c${a.containers.length}`, name, x: Math.round(x), z: Math.round(z), ry: rng2ry(a, x, z), lock, loot });
}
const rng2ry = (a: Area, x: number, z: number) => Math.atan2(z - a.z, x - a.x);

const rnd = (rng: () => number, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

// ---------- архетипы ----------

function fillMining(a: Area, rng: () => number, loot: LootFn) {
  a.powered = rng() < 0.35;
  // Штрек — крупное хранилище у центра, вокруг — ремзона и барак.
  addBuilding(a, 'storage', 'Штрек', a.x, a.z, 12, 10, 5.2);
  addBuilding(a, 'workshop', 'Ремзона', a.x + 18, a.z - 8, 8, 7, 3.8);
  addBuilding(a, 'house', 'Барак', a.x - 17, a.z + 6, 8, 7, 3.4);
  if (rng() < 0.6) addBuilding(a, 'house', 'Барак', a.x + 6, a.z + 17, 7, 7, 3.2);
  a.extras.push({ id: `${a.id}_gen`, kind: 'generator', x: a.x - 4, z: a.z - 12, ry: 0 });
  a.extras.push({ id: `${a.id}_wb`, kind: 'workbench', x: a.x + 15, z: a.z - 4, ry: Math.PI / 2 });
  // Лут смещён к металлу и технике: шахта — про добычу, а не про садоводство.
  addContainer(a, 'Ящик руды', a.x + 5, a.z + 3, 0, [
    { id: 'scrap_metal', qty: rnd(rng, 6, 12) }, { id: 'wire', qty: rnd(rng, 2, 5) }, { id: 'circuit', qty: rnd(rng, 0, 2) },
  ].filter((l) => l.qty > 0));
  addContainer(a, 'Шкафчик шахтёра', a.x - 15, a.z + 9, rng() < 0.35 ? rnd(rng, 20, 45) : 0, loot(rng, 1));
  addNpc(a, rng, 'Шахтёр', a.x - 12, a.z + 2, 'gen_citizen', { faction: 'obshchina' });
  if (rng() < 0.5) addNpc(a, rng, 'Охрана', a.x + 10, a.z + 10, 'gen_guard', { faction: 'obshchina', look: { cloth: 0x3a4a3a, skin: 0xb89478 } });
  if (rng() < 0.3) a.enemies.push({ id: `${a.id}_e0`, type: 'raider', x: a.x + 30, z: a.z - 25, patrol: 8 });
  for (let k = 0; k < 2; k++) a.lamps.push({ x: a.x + Math.cos(k * 2.4 + 0.5) * 11, z: a.z + Math.sin(k * 2.4 + 0.5) * 11 });
  for (let k = 0; k < 4; k++) {
    const kinds: ('crate' | 'barrel' | 'beam' | 'crateHeavy')[] = ['crate', 'barrel', 'beam', 'crateHeavy'];
    a.props.push({ id: `${a.id}_p${k}`, kind: pick(rng, kinds), x: a.x + (rng() - 0.5) * 30, z: a.z + (rng() - 0.5) * 30, ry: rng() * 3 });
  }
  a.extras.push({ id: `${a.id}_laundry`, kind: 'laundry', x: a.x - 17, z: a.z + 1, ry: 0.6 });
  a.extras.push({ id: `${a.id}_ant`, kind: 'antenna', x: a.x + 18, z: a.z - 2, ry: 0 });
  a.extras.push({ id: `${a.id}_cable`, kind: 'cable', x: a.x + 7, z: a.z - 5, ry: Math.atan2(-8 - 6, 18 + 17), sx: 22 } as any);
}

function fillCheckpoint(a: Area, rng: () => number, _loot: LootFn) {
  a.powered = true; // прожекторы — смысл блокпоста
  // Дорога проходит через центр; два каземата смотрят друг на друга через проезжую часть.
  const road = rng() * Math.PI;
  const dx = Math.cos(road), dz = Math.sin(road);
  for (const s of [-1, 1]) {
    const bx = a.x + dx * 15 * s, bz = a.z + dz * 15 * s;
    addBuilding(a, 'bunker', 'Каземат', bx, bz, 7, 6, 4.2);
  }
  // Противотранспортный ёж: поперёк дороги, посередине.
  for (let k = -1; k <= 1; k++) {
    a.props.push({ id: `${a.id}_bar${k + 1}`, kind: k === 0 ? 'beam' : 'crateHeavy', x: a.x + dz * k * 3.4, z: a.z - dx * k * 3.4, ry: road });
  }
  a.extras.push({ id: `${a.id}_sign`, kind: 'sign', x: a.x + dz * 4.5, z: a.z - dx * 4.5, ry: road, text: 'СТОЙ. КОНТРОЛЬ. ПРЕДЪЯВИТЕ ДОКУМЕНТЫ ИЛИ НАЗОВИТЕ, КОГО ЗНАЕТЕ. СТРЕЛЯЕМ ТОЧНО, НО НЕ СРАЗУ.' });
  for (let k = 0; k < 4; k++) a.lamps.push({ x: a.x + Math.cos(k * 1.57 + 0.4) * 9, z: a.z + Math.sin(k * 1.57 + 0.4) * 9 });
  addNpc(a, rng, 'Охрана', a.x + dz * 2.5, a.z - dx * 2.5, 'gen_guard', { faction: 'obshchina', look: { cloth: 0x3a4a3a, skin: 0xb89478 } });
  addNpc(a, rng, 'Охрана', a.x - dz * 2.5, a.z + dx * 2.5, 'gen_guard', { faction: 'obshchina', look: { cloth: 0x3a4a3a, skin: 0xb89478 } });
  if (rng() < 0.25) for (let k = 0; k < 2; k++) a.enemies.push({ id: `${a.id}_e${k}`, type: 'raider', x: a.x + dx * (26 + k * 6), z: a.z + dz * (26 + k * 6), patrol: 6 });
  addContainer(a, 'Армейский ящик', a.x - dx * 13, a.z - dz * 13, rng() < 0.5 ? rnd(rng, 30, 55) : 0, [
    { id: 'ammo_545', qty: rnd(rng, 20, 34) }, { id: 'ammo_9mm', qty: rnd(rng, 10, 18) }, { id: 'bandage', qty: rnd(rng, 1, 2) },
  ]);
  a.props.push({ id: `${a.id}_pbarrel`, kind: 'barrel', x: a.x - dx * 16, z: a.z - dz * 16, ry: 0 });
  for (let k = 0; k < 2; k++) a.extras.push({ id: `${a.id}_ant${k}`, kind: 'antenna', x: a.x + dx * (15 * (k ? 1 : -1)) + dz * 3, z: a.z + dz * (15 * (k ? 1 : -1)) - dx * 3, ry: 0 });
  a.props.push({ id: `${a.id}_sand`, kind: 'crateHeavy', x: a.x + dz * 5, z: a.z - dx * 5, ry: road });
}

function fillFarm(a: Area, rng: () => number, loot: LootFn) {
  a.powered = rng() < 0.3; // фермеры: «свет по расписанию, расписание — к нам»
  addBuilding(a, 'storage', 'Амбар', a.x, a.z - 6, 9, 7, 4.6);
  addBuilding(a, 'house', 'Фермерский дом', a.x - 15, a.z + 6, 8, 7, 3.4);
  if (rng() < 0.6) addBuilding(a, 'house', 'Летняя кухня', a.x + 13, a.z + 8, 6, 6, 3);
  // Грядки — частокол из балок, чтобы огородник не сплутал их с дорогой.
  for (let k = 0; k < 4; k++) a.props.push({ id: `${a.id}_fence${k}`, kind: 'beam', x: a.x - 14 + k * 9, z: a.z + 14, ry: 0 });
  a.extras.push({ id: `${a.id}_bed`, kind: 'bed', x: a.x - 17, z: a.z + 8, ry: 0 });
  a.extras.push({ id: `${a.id}_sign`, kind: 'sign', x: a.x + 4, z: a.z + 16, ry: 0.3, text: 'ФЕРМА. ПРОДАЁМ: КОНСЕРВЫ, ВОДУ, УВАЖЕНИЕ. НЕ ПРОДАЁМ: ЗЕМЛЮ И ПОГОДУ.' });
  addNpc(a, rng, 'Фермер', a.x - 10, a.z + 2, 'gen_trader', { trader: 'general', faction: 'obshchina', look: { cloth: 0x5a4a38, skin: 0xb89478 } });
  addNpc(a, rng, 'Житель', a.x + 8, a.z - 2, 'gen_citizen');
  addContainer(a, 'Полки с консервами', a.x - 2, a.z - 8, 0, [
    { id: 'canned', qty: rnd(rng, 3, 6) }, { id: 'ration', qty: rnd(rng, 2, 4) }, { id: 'water', qty: rnd(rng, 2, 4) }, { id: 'credits', qty: rnd(rng, 15, 45) },
  ]);
  if (rng() < 0.5) addContainer(a, 'Сундук под кроватью', a.x - 16, a.z + 8.6, rng() < 0.5 ? 25 : 0, loot(rng, 1));
  if (a.lamps.length === 0) a.lamps.push({ x: a.x, z: a.z + 2 });
  a.extras.push({ id: `${a.id}_laundry`, kind: 'laundry', x: a.x - 14, z: a.z + 11, ry: 1.1 });
  a.extras.push({ id: `${a.id}_stall`, kind: 'crateStatic', x: a.x - 9, z: a.z - 1, ry: 0.2, sx: 1.8, sy: 0.9, sz: 0.9 } as any);
  a.props.push({ id: `${a.id}_sack0`, kind: 'crate', x: a.x - 9, z: a.z - 2, ry: 0.3 }, { id: `${a.id}_sack1`, kind: 'crate', x: a.x - 7, z: a.z - 1, ry: 0.8 });
}

function fillRadio(a: Area, rng: () => number, loot: LootFn) {
  a.powered = true; // передатчик не прощает тишины
  addBuilding(a, 'hall', 'Радиостанция', a.x, a.z, 9, 9, 4.4);
  addBuilding(a, 'house', 'Кубрик дежурного', a.x + 15, a.z + 10, 6, 6, 3.2);
  a.extras.push({ id: `${a.id}_radio`, kind: 'radio', x: a.x - 2, z: a.z + 2, ry: 0.4 });
  a.extras.push({ id: `${a.id}_sign`, kind: 'sign', x: a.x - 6, z: a.z + 9, ry: -0.2, text: 'РАДИОМАЯК. ЭФИР ВЕДЁТСЯ КРУГЛОСУТОЧНО. ПОМЕХИ — К САМОМУ МАЯКУ, А НЕ К ДЕЖУРНОМУ.' });
  a.terminals.push({ id: `${a.id}_term`, x: a.x + 2.5, z: a.z - 2.5, ry: Math.PI, content: 'proc:' + hashInt(Math.round(a.x), Math.round(a.z), 3) });
  addNpc(a, rng, 'Радиотехник', a.x + 2, a.z + 3, 'gen_citizen', { faction: 'eidos', look: { cloth: 0x2a3038, skin: 0xb89478 } });
  if (rng() < 0.4) addNpc(a, rng, 'Дежурный', a.x + 13, a.z + 11, 'gen_citizen');
  // Лут смещён к электронике: платы, провода, ячейки.
  addContainer(a, 'Шкаф с аппаратурой', a.x - 2, a.z - 3, rnd(rng, 25, 55), [
    { id: 'circuit', qty: rnd(rng, 2, 4) }, { id: 'wire', qty: rnd(rng, 3, 6) }, { id: 'energy_cell', qty: rnd(rng, 1, 3) }, { id: 'scrap_metal', qty: rnd(rng, 2, 5) },
  ]);
  if (rng() < 0.35) addContainer(a, 'Пайковый рундук', a.x + 15, a.z + 11.5, 0, loot(rng, 1));
  for (let k = 0; k < 2; k++) a.lamps.push({ x: a.x + Math.cos(k * 2.1 + 1) * 8, z: a.z + Math.sin(k * 2.1 + 1) * 8 });
  a.props.push({ id: `${a.id}_p0`, kind: 'crate', x: a.x + 7, z: a.z - 6, ry: 0.3 }, { id: `${a.id}_p1`, kind: 'beam', x: a.x - 9, z: a.z + 7, ry: 1.1 });
  a.extras.push({ id: `${a.id}_ant0`, kind: 'antenna', x: a.x - 8, z: a.z - 6, ry: 0 }, { id: `${a.id}_ant1`, kind: 'antenna', x: a.x + 8, z: a.z - 7, ry: 0 });
  a.extras.push({ id: `${a.id}_cable0`, kind: 'cable', x: a.x + 5, z: a.z + 2, ry: 0.9, sx: 14 } as any);
}

function fillDeadnode(a: Area, rng: () => number, loot: LootFn) {
  a.powered = false; // мёртв — значит, выключен
  const n = 3 + (rng() < 0.5 ? 1 : 0);
  for (let k = 0; k < n; k++) {
    const ang = (k / n) * Math.PI * 2 + rng() * 0.5;
    const r = 14 + rng() * 10;
    addBuilding(a, 'ruin', 'Развалина', a.x + Math.cos(ang) * r, a.z + Math.sin(ang) * r, 6 + rng() * 5, 6 + rng() * 4, 2.2 + rng() * 1.4, 'ruin');
  }
  // Никаких НПС. Зато много тех, кто остался.
  const raiders = 3 + (rng() < 0.5 ? 1 : 0);
  for (let k = 0; k < raiders; k++) {
    const ang = rng() * Math.PI * 2;
    a.enemies.push({ id: `${a.id}_e${k}`, type: 'raider', x: a.x + Math.cos(ang) * (8 + rng() * 22), z: a.z + Math.sin(ang) * (8 + rng() * 22), patrol: 10 });
  }
  if (rng() < 0.5) a.enemies.push({ id: `${a.id}_drone`, type: 'drone', x: a.x, z: a.z, patrol: 14 });
  // Лут лучше обычного (тир 2), но под охраной и замками: риск оправдан.
  const boxNames = ['Сейф без владельца', 'Ограбленный шкаф', 'Тайник сталкеров'];
  for (let k = 0; k < 2; k++) {
    addContainer(a, pick(rng, boxNames), a.x + (rng() - 0.5) * 36, a.z + (rng() - 0.5) * 36, rng() < 0.6 ? rnd(rng, 35, 70) : 0, loot(rng, 2));
  }
  a.props.push(
    { id: `${a.id}_bx0`, kind: 'barrelExp', x: a.x + 6, z: a.z + 4, ry: 0 },
    { id: `${a.id}_bx1`, kind: 'barrelExp', x: a.x - 8, z: a.z - 7, ry: 0 },
    { id: `${a.id}_pc0`, kind: 'crate', x: a.x + 2, z: a.z - 10, ry: 0.4 },
  );
  a.extras.push({ id: `${a.id}_cable0`, kind: 'cable', x: a.x - 2, z: a.z + 1, ry: 0.2, sx: 18 } as any);
  a.extras.push({ id: `${a.id}_ant0`, kind: 'antenna', x: a.x + 10, z: a.z + 5, ry: 0.3 });
  a.props.push({ id: `${a.id}_beam0`, kind: 'beam', x: a.x + 11, z: a.z + 6, ry: 0.8 });
}

const FILLS: Record<ArchetypeId, (a: Area, rng: () => number, loot: LootFn) => void> = {
  mining: fillMining, checkpoint: fillCheckpoint, farm: fillFarm, radio: fillRadio, deadnode: fillDeadnode,
};

/**
 * Наполняет уже созданную область (через mkArea) содержанием архетипа.
 * Мутирует и возвращает `a`. Детерминирована при фиксированном `rng`.
 */
export function fillArchetype(a: Area, kind: ArchetypeId, rng: () => number, loot: LootFn): Area {
  a.archetype = kind;
  FILLS[kind](a, rng, loot);
  return a;
}
