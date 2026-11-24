// Контентные данные: предметы, навыки, перки, архетипы, рецепты.

export type SpecialKey = 'STR' | 'PER' | 'END' | 'CHA' | 'INT' | 'AGI' | 'LCK';
export const SPECIAL_KEYS: SpecialKey[] = ['STR', 'PER', 'END', 'CHA', 'INT', 'AGI', 'LCK'];
export const SPECIAL_INFO: Record<SpecialKey, { name: string; desc: string }> = {
  STR: { name: 'Сила', desc: 'Переносимый вес, ближний бой, масса поднимаемых предметов, способность выбивать двери.' },
  PER: { name: 'Восприятие', desc: 'Обнаружение скрытых объектов, дальность тревоги, точность стрельбы, навык наблюдательности.' },
  END: { name: 'Выносливость', desc: 'Здоровье, запас сил, сопротивление ядам, радиации и падению.' },
  CHA: { name: 'Харизма', desc: 'Переговоры, цены у торговцев, отношение компаньонов.' },
  INT: { name: 'Интеллект', desc: 'Очки навыков, наука, взлом, технические решения и понимание найденных технологий.' },
  AGI: { name: 'Ловкость', desc: 'Скорость, скрытность, очки действий, скорость перезарядки, меткость.' },
  LCK: { name: 'Удача', desc: 'Критические попадания, исходы проверок, качество находок.' },
};

export type SkillKey = 'smallArms' | 'heavy' | 'melee' | 'unarmed' | 'stealth' | 'lockpicking' | 'hacking' | 'science' | 'medicine' | 'repair' | 'engineering' | 'speech' | 'barter' | 'survival' | 'awareness' | 'electronics';
type S = Record<SpecialKey, number>;
export const SKILLS: { key: SkillKey; name: string; desc: string; base: (s: S) => number }[] = [
  { key: 'smallArms', name: 'Лёгкое оружие', desc: 'Пистолеты, карабины, дробовики и энергетическое оружие.', base: (s) => 5 + s.AGI * 4 },
  { key: 'heavy', name: 'Тяжёлое оружие', desc: 'Пулемёты, гранаты и взрывчатка.', base: (s) => 2 * s.STR + 2 * s.END },
  { key: 'melee', name: 'Ближний бой', desc: 'Холодное оружие и инструменты.', base: (s) => 20 + 2 * (s.STR + s.AGI) },
  { key: 'unarmed', name: 'Рукопашная', desc: 'Бой без оружия.', base: (s) => 30 + 2 * (s.STR + s.AGI) },
  { key: 'stealth', name: 'Скрытность', desc: 'Снижает дальность обнаружения.', base: (s) => 5 + 3 * s.AGI },
  { key: 'lockpicking', name: 'Взлом замков', desc: 'Механические замки контейнеров и дверей.', base: (s) => 10 + s.PER + s.AGI * 2 },
  { key: 'hacking', name: 'Взлом систем', desc: 'Терминалы и системы безопасности.', base: (s) => s.INT * 3 + s.PER },
  { key: 'science', name: 'Наука', desc: 'Понимание экспериментальных установок и данных.', base: (s) => 4 * s.INT },
  { key: 'medicine', name: 'Медицина', desc: 'Лечение и диагностика.', base: (s) => 2 * (s.PER + s.INT) },
  { key: 'repair', name: 'Ремонт', desc: 'Восстановление механизмов и оружия.', base: (s) => 3 * s.INT + s.AGI },
  { key: 'engineering', name: 'Инженерия', desc: 'Энергосети, схемы, взрывчатка.', base: (s) => 3 * s.INT + s.STR },
  { key: 'speech', name: 'Красноречие', desc: 'Убеждение, запугивание, обман.', base: (s) => 5 + 4 * s.CHA },
  { key: 'barter', name: 'Торговля', desc: 'Цены у торговцев.', base: (s) => 4 + 3 * s.CHA + s.LCK },
  { key: 'survival', name: 'Выживание', desc: 'Выживание в пустошах, сопротивление голоду и жажде.', base: (s) => 2 * (s.END + s.INT) },
  { key: 'awareness', name: 'Наблюдательность', desc: 'Замечать детали, секреты и ловушки.', base: (s) => 5 + 4 * s.PER },
  { key: 'electronics', name: 'Электроника', desc: 'Схемы, датчики, ремонт электроники.', base: (s) => 2 * s.INT + 2 * s.AGI + 5 },
];

export interface Perk { id: string; name: string; desc: string; level: number; req?: Partial<S>; skill?: [SkillKey, number] }
export const PERKS: Perk[] = [
  { id: 'fast_reflex', name: 'Быстрая реакция', desc: 'Перезарядка на 30% быстрее, +1 ОД в тактическом режиме.', level: 2, req: { AGI: 6 } },
  { id: 'tech_genius', name: 'Технический гений', desc: '+10 к Взлому, Науке, Инженерии. Открывает технические реплики и варианты в терминалах.', level: 2, req: { INT: 7 } },
  { id: 'field_medic', name: 'Полевой медик', desc: 'Лечебные предметы эффективнее на 50%, +15 к Медицине.', level: 2, skill: ['medicine', 30] },
  { id: 'negotiator', name: 'Переговорщик', desc: '+15 к Красноречию, скидка 10% у торговцев.', level: 4, req: { CHA: 6 } },
  { id: 'ghost', name: 'Мастер скрытности', desc: 'В приседе вас замечают с дистанции в 2 раза меньшей.', level: 4, skill: ['stealth', 50] },
  { id: 'sniper', name: 'Снайпер', desc: 'Попадания в голову наносят ×1.5 урона, спред при прицеливании уменьшен вдвое.', level: 6, req: { PER: 7, AGI: 6 } },
  { id: 'engineer', name: 'Инженер', desc: 'Взрывы (ваши) на 35% мощнее. Крафт даёт двойной выход боеприпасов.', level: 6, skill: ['engineering', 50] },
  { id: 'observer', name: 'Наблюдатель', desc: 'Скрытые объекты и секреты видны всегда. Враги отмечаются на компасе в радиусе 60 м.', level: 4, req: { PER: 7 } },
  { id: 'robotics', name: 'Эксперт по робототехнике', desc: '+30% урона по машинам, дроны можно перепрограммировать из терминалов.', level: 6, skill: ['electronics', 50] },
  { id: 'analyst', name: 'Аналитик', desc: 'Показывает шансы проверок навыков и параметры целей.', level: 2, req: { INT: 6 } },
  { id: 'survivor', name: 'Выживший', desc: 'Урон от падения -50%, голод и жажда в 2 раза медленнее, +20 здоровья.', level: 2, req: { END: 6 } },
  { id: 'manipulator', name: 'Манипулятор', desc: 'Открывает варианты «Обман» в диалогах, +15% при продаже.', level: 8, req: { CHA: 7 }, skill: ['speech', 55] },
  { id: 'master', name: 'Мастер своего дела', desc: 'Снимает потолок 80: любой навык можно довести рангами до 100.', level: 8, req: { INT: 6 } },
];

export interface Archetype { id: string; name: string; desc: string; special: S; tags: SkillKey[] }
export const ARCHETYPES: Archetype[] = [
  { id: 'engineer', name: 'Инженер', desc: 'Руки из нужного места. Системы и механизмы покоряются.', special: { STR: 4, PER: 5, END: 5, CHA: 4, INT: 9, AGI: 5, LCK: 3 }, tags: ['repair', 'engineering', 'hacking'] },
  { id: 'diplomat', name: 'Дипломат', desc: 'Слово сильнее выстрела — если знать, что сказать.', special: { STR: 3, PER: 5, END: 4, CHA: 9, INT: 6, AGI: 4, LCK: 4 }, tags: ['speech', 'barter', 'awareness'] },
  { id: 'soldier', name: 'Солдат', desc: 'Огневая мощь и крепкое здоровье.', special: { STR: 7, PER: 5, END: 8, CHA: 3, INT: 3, AGI: 6, LCK: 3 }, tags: ['smallArms', 'heavy', 'survival'] },
  { id: 'scout', name: 'Разведчик', desc: 'Тихо пришёл — тихо ушёл. Желательно с добычей.', special: { STR: 3, PER: 8, END: 4, CHA: 4, INT: 5, AGI: 8, LCK: 3 }, tags: ['stealth', 'lockpicking', 'smallArms'] },
  { id: 'scientist', name: 'Учёный', desc: 'Понимает то, от чего другим становится дурно.', special: { STR: 3, PER: 6, END: 4, CHA: 4, INT: 10, AGI: 4, LCK: 4 }, tags: ['science', 'medicine', 'electronics'] },
  { id: 'custom', name: 'Свой путь', desc: 'Все характеристики по 5. Распределите 5 очков самостоятельно.', special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 }, tags: [] },
];

export const BACKGROUNDS = [
  { id: 'courier', name: 'Курьер «Эйдос»', desc: 'Вы возили посылки между объектами технократов. Ленц вас узнает. Бонус: репутация «Эйдос» +15, Электроника +10.' },
  { id: 'native', name: 'Дитя Шлюза', desc: 'Вы выросли в здешних местах. Староста помнит вас ребёнком. Бонус: репутация Общины +15, Выживание +10.' },
  { id: 'fugitive', name: 'Беглец из Инкубатора', desc: 'Вы помните белый свет, провода и чей-то голос. Бонус: Наука +10, реплики об Архоне, но Эйдос подозрителен.' },
  { id: 'drifter', name: 'Бродяга', desc: 'Никому ничего не должны. Бонус: +100 кредитов, Скрытность +10.' },
];

// ---------- Предметы ----------
export type ItemCat = 'weapon' | 'ammo' | 'armor' | 'med' | 'tool' | 'component' | 'electronics' | 'doc' | 'artifact' | 'key' | 'food' | 'water' | 'quest';
export interface WeaponStats {
  skill: SkillKey; kind: 'gun' | 'melee' | 'thrown'; dmg: number; vel: number; bm: number; rpm: number; mag: number; ammo: string;
  pellets: number; spread: number; reload: number; ap: number; pen: number; auto: boolean; recoil: number; drag: number; grav: number;
  range?: number; color?: number; energy?: boolean; len: number; snd: number;
}
export interface ItemDef { id: string; name: string; cat: ItemCat; weight: number; value: number; desc: string; stack?: boolean; weapon?: WeaponStats; armor?: number; heal?: number; tags?: string[] }
const W = (o: Partial<WeaponStats> & { skill: SkillKey; dmg: number; vel: number; mag: number; ammo: string }): WeaponStats => ({
  kind: 'gun', bm: 0.008, rpm: 300, pellets: 1, spread: 1, reload: 1.6, ap: 3, pen: 0.1, auto: false, recoil: 1, drag: 0.0006, grav: 1, len: 0.6, snd: 1, ...o,
});

export const ITEMS: Record<string, ItemDef> = {};
const add = (d: ItemDef) => (ITEMS[d.id] = d);
add({ id: 'pistol_r9', name: 'Пистолет Р-9', cat: 'weapon', weight: 1.1, value: 120, desc: 'Надёжный кинетический пистолет. Скорость пули 380 м/с, баллистика честная.', weapon: W({ skill: 'smallArms', dmg: 22, vel: 380, mag: 12, ammo: 'ammo_9mm', rpm: 300, spread: 1.1, len: 0.3, snd: 0.8 }) });
add({ id: 'carbine_bee', name: 'Карабин «Шмель»', cat: 'weapon', weight: 3.4, value: 340, desc: 'Автоматический карабин, 600 выстрелов в минуту.', weapon: W({ skill: 'smallArms', dmg: 17, vel: 720, mag: 30, ammo: 'ammo_545', rpm: 600, auto: true, bm: 0.004, spread: 1.5, recoil: 1.2, len: 0.8, snd: 1.1 }) });
add({ id: 'shotgun_boar', name: 'Дробовик «Кабан»', cat: 'weapon', weight: 3.8, value: 280, desc: 'Восемь дробин за выстрел. Страшен вблизи, бесполезен на дистанции.', weapon: W({ skill: 'smallArms', dmg: 9, vel: 400, mag: 6, ammo: 'ammo_12g', rpm: 70, pellets: 8, spread: 4.5, bm: 0.0035, reload: 2.8, ap: 4, recoil: 2.2, len: 0.9, snd: 1.5, drag: 0.001 }) });
add({ id: 'rifle_needle', name: 'Винтовка «Игла»', cat: 'weapon', weight: 5.2, value: 620, desc: 'Снайперская система. 900 м/с, минимальный разброс.', weapon: W({ skill: 'smallArms', dmg: 95, vel: 900, mag: 5, ammo: 'ammo_762', rpm: 50, spread: 0.12, bm: 0.012, reload: 2.8, ap: 5, pen: 0.5, recoil: 2.6, len: 1.1, snd: 1.6, drag: 0.0003 }) });
add({ id: 'lmg_katok', name: 'Пулемёт «Каток»', cat: 'weapon', weight: 9, value: 800, desc: 'Ручной пулемёт, 100 патронов в коробе. Тяжёлый.', weapon: W({ skill: 'heavy', dmg: 20, vel: 800, mag: 100, ammo: 'ammo_762', rpm: 800, auto: true, bm: 0.009, spread: 2.4, reload: 4.2, ap: 4, recoil: 1.4, len: 1.0, snd: 1.5 }) });
add({ id: 'plasma_em', name: 'Плазменный излучатель', cat: 'weapon', weight: 3, value: 700, desc: 'Экспериментальное энергетическое оружие. Медленные сгустки без падения.', weapon: W({ skill: 'smallArms', dmg: 34, vel: 140, mag: 20, ammo: 'energy_cell', rpm: 240, bm: 0.0002, spread: 0.7, drag: 0, grav: 0, pen: 0.6, energy: true, color: 0x66ffcc, len: 0.5, snd: 1 }) });
add({ id: 'wrench', name: 'Гаечный ключ', cat: 'weapon', weight: 1.5, value: 15, desc: 'Универсальный инструмент и аргумент.', weapon: W({ skill: 'melee', kind: 'melee', dmg: 20, vel: 9, mag: 0, ammo: '', range: 2.4, ap: 2, rpm: 90, bm: 1.5, len: 0.4 }) });
add({ id: 'grenade', name: 'Осколочная граната', cat: 'weapon', weight: 0.6, value: 60, desc: 'Бросается как физический объект. Взрыв через 3 секунды.', stack: true, weapon: W({ skill: 'heavy', kind: 'thrown', dmg: 150, vel: 14, mag: 0, ammo: '', ap: 3, bm: 0.5 }) });
add({ id: 'ammo_9mm', name: '9мм патроны', cat: 'ammo', weight: 0.02, value: 1, desc: 'Пистолетные патроны.', stack: true });
add({ id: 'ammo_545', name: '5.45 патроны', cat: 'ammo', weight: 0.02, value: 2, desc: 'Карабинные патроны.', stack: true });
add({ id: 'ammo_12g', name: '12к картечь', cat: 'ammo', weight: 0.05, value: 3, desc: 'Дробовые патроны.', stack: true });
add({ id: 'ammo_762', name: '7.62 патроны', cat: 'ammo', weight: 0.03, value: 3, desc: 'Винтовочные патроны.', stack: true });
add({ id: 'energy_cell', name: 'Энергоячейка', cat: 'ammo', weight: 0.2, value: 25, desc: 'Стандартный накопитель энергии.', stack: true, tags: ['energy', 'technology'] });
add({ id: 'jacket', name: 'Кожаная куртка', cat: 'armor', weight: 3, value: 60, armor: 0.1, desc: 'Защищает от царапин. Поверхностно.' });
add({ id: 'plates', name: 'Пластинчатый бронежилет', cat: 'armor', weight: 9, value: 260, armor: 0.28, desc: 'Самодельная броня из металлолома.' });
add({ id: 'techsuit', name: 'Технокостюм «Эйдос»', cat: 'armor', weight: 5, value: 600, armor: 0.38, desc: 'Лёгкий композит с терморегуляцией. Редкий.' });
add({ id: 'medkit', name: 'Аптечка', cat: 'med', weight: 0.8, value: 55, heal: 45, stack: true, desc: 'Восстанавливает 45 здоровья.' });
add({ id: 'bandage', name: 'Бинт', cat: 'med', weight: 0.1, value: 10, heal: 15, stack: true, desc: 'Останавливает кровотечение, +15 здоровья.' });
add({ id: 'stim', name: 'Стимулятор', cat: 'med', weight: 0.1, value: 40, heal: 25, stack: true, desc: '+25 здоровья и полный запас сил.' });
add({ id: 'antirad', name: 'Антирад', cat: 'med', weight: 0.1, value: 35, stack: true, desc: 'Выводит радиацию.' });
add({ id: 'ration', name: 'Паёк', cat: 'food', weight: 0.4, value: 12, stack: true, desc: 'Питательная масса неопределённого происхождения.' });
add({ id: 'canned', name: 'Консервы «Тушёнка-Ω»', cat: 'food', weight: 0.5, value: 18, stack: true, desc: 'Срок годности: «да». Состав: «тоже да».' });
add({ id: 'water', name: 'Вода очищенная', cat: 'water', weight: 0.5, value: 8, stack: true, desc: 'Бутылка воды.' });
add({ id: 'scrap_metal', name: 'Металлолом', cat: 'component', weight: 0.5, value: 4, stack: true, desc: 'Основа любого ремонта.' });
add({ id: 'wire', name: 'Провода', cat: 'component', weight: 0.1, value: 5, stack: true, desc: 'Медные провода.' });
add({ id: 'circuit', name: 'Плата', cat: 'electronics', weight: 0.2, value: 30, stack: true, desc: 'Электронная плата.' });
add({ id: 'power_core', name: 'Силовой элемент', cat: 'electronics', weight: 2, value: 220, desc: 'Компактный источник энергии. Дорого и полезно.', tags: ['energy'] });
add({ id: 'lockpicks', name: 'Набор отмычек', cat: 'tool', weight: 0.2, value: 45, desc: '+10 к Взлому замков, пока в инвентаре.' });
add({ id: 'toolkit', name: 'Набор инструментов', cat: 'tool', weight: 2, value: 90, desc: '+10 к Ремонту и Инженерии.' });
add({ id: 'multitool', name: 'Мультитул-декодер', cat: 'tool', weight: 0.4, value: 120, desc: '+10 к Взлому систем.' });
add({ id: 'keycard', name: 'Ключ-карта «Ω-3»', cat: 'key', weight: 0.05, value: 0, desc: 'Магнитная карта доступа Подстанции Ω-3.' });
add({ id: 'relay_unit', name: 'Реле-стабилизатор', cat: 'quest', weight: 1, value: 80, desc: 'Редкая деталь: Тихон ищет её уже два года.' });
add({ id: 'data_shard', name: 'Носитель данных', cat: 'doc', weight: 0.05, value: 20, desc: 'Содержит аудиодневник курьера.' });
add({ id: 'archon_fragment', name: 'Фрагмент Архона', cat: 'artifact', weight: 0.3, value: 1000, desc: 'Кристалл с неизвестной структурой. Он тёплый. Он слушает.', tags: ['archon'] });
add({ id: 'personal_cell', name: 'Личный накопитель', cat: 'electronics', weight: 3, value: 500, desc: 'Накопитель, заряженный от подстанции Ω-3. Хватит на годы.' });

export const WEAPON_IDS = Object.keys(ITEMS).filter((k) => ITEMS[k].weapon);

export interface Recipe { id: string; name: string; needs: Record<string, number>; gives: Record<string, number>; skill?: [SkillKey, number]; note?: string }
export const RECIPES: Recipe[] = [
  { id: 'r_ammo9', name: '9мм патроны ×12', needs: { scrap_metal: 2 }, gives: { ammo_9mm: 12 }, skill: ['repair', 20] },
  { id: 'r_ammo545', name: '5.45 патроны ×15', needs: { scrap_metal: 3 }, gives: { ammo_545: 15 }, skill: ['repair', 30] },
  { id: 'r_ammo12', name: '12к картечь ×8', needs: { scrap_metal: 3, wire: 1 }, gives: { ammo_12g: 8 }, skill: ['repair', 30] },
  { id: 'r_cell', name: 'Энергоячейка ×2', needs: { wire: 3, circuit: 1 }, gives: { energy_cell: 2 }, skill: ['electronics', 35] },
  { id: 'r_bandage', name: 'Бинт ×3', needs: { wire: 1, ration: 1 }, gives: { bandage: 3 }, skill: ['medicine', 15] },
  { id: 'r_medkit', name: 'Аптечка', needs: { bandage: 2, circuit: 1 }, gives: { medkit: 1 }, skill: ['medicine', 40] },
  { id: 'r_grenade', name: 'Граната', needs: { scrap_metal: 3, wire: 1, ammo_9mm: 4 }, gives: { grenade: 1 }, skill: ['engineering', 45] },
  { id: 'r_picks', name: 'Набор отмычек', needs: { scrap_metal: 2, wire: 2 }, gives: { lockpicks: 1 }, skill: ['repair', 25] },
];

export const FACTIONS = {
  obshchina: { name: 'Община Шлюза', color: '#d99a3a', desc: 'Потомки рабочих и техников, пытающиеся восстановить обычную жизнь: школы, налоги, электричество. Их оружие — договорённости и усталость. Недостаток: ради порядка готовы на удобную ложь.' },
  eidos: { name: 'Технократы «Эйдос»', color: '#6ac9a0', desc: 'Инженеры и нейроучёные, уверенные, что развитие ИИ — единственный путь вперёд. У них есть технологии и логика. И Инкубатор, о котором они не любят говорить.' },
} as const;
export type FactionKey = keyof typeof FACTIONS;

export const repTitle = (v: number) => (v >= 60 ? 'Союзник' : v >= 25 ? 'Друг' : v > -25 ? 'Нейтрален' : v > -60 ? 'Недоволен' : 'Враг');
export const xpForLevel = (l: number) => Math.round(80 * l * (1 + l * 0.18));
export const MAX_LEVEL = 20;
