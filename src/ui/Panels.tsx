import { useEffect, useMemo, useRef, useState } from 'react';
import { CloudSaves, SubmitRun } from './Cloud';
import { useGame, useHud, BIND_LABELS, DEFAULT_BINDINGS, type Panel as PanelId } from '@/game/store';
import { ITEMS, PERKS, SKILLS, SPECIAL_INFO, SPECIAL_KEYS, FACTIONS, repTitle, xpForLevel, type ItemCat, type FactionKey } from '@/game/data';
import { CODEX, questTitle, questDesc, questCat } from '@/game/content';
import { skillCap } from '@/game/skills';
import { karmaColor, karmaHint, karmaName } from '@/game/karma';
import { areasNear, heightAt } from '@/game/terrain';
import { engine } from '@/game/engine';
import { Btn, Panel, Bar, Tag } from './kit';
import { cn } from '@/utils/cn';

const TABS: { id: PanelId; label: string }[] = [
  { id: 'character', label: 'Персонаж' }, { id: 'inventory', label: 'Инвентарь' }, { id: 'skills', label: 'Навыки' }, { id: 'perks', label: 'Перки' },
  { id: 'quests', label: 'Задания' }, { id: 'map', label: 'Карта' }, { id: 'factions', label: 'Фракции' }, { id: 'companions', label: 'Компаньоны' },
  { id: 'archive', label: 'Архив' }, { id: 'settings', label: 'Настройки' },
];
const CATS: Record<ItemCat | 'all', string> = { all: 'Все', weapon: 'Оружие', ammo: 'Патроны', armor: 'Броня', med: 'Медицина', tool: 'Инструменты', component: 'Компоненты', electronics: 'Электроника', doc: 'Документы', artifact: 'Артефакты', key: 'Ключи', food: 'Еда', water: 'Вода', quest: 'Квест' };

export function Menus() {
  const panel = useGame((s) => s.ui.panel);
  const setUi = useGame((s) => s.setUi);
  const close = useGame((s) => s.closeUi);
  if (!panel) return null;
  if (panel === 'pause') return <PauseMenu />;
  const cur = panel === 'journal' ? 'quests' : panel;
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-3 backdrop-blur-[2px]">
      <div className="scan relative flex h-[88vh] w-full max-w-6xl flex-col border border-[#2a3630] bg-[#0b0e0d]">
        <div className="flex items-center border-b border-[#2a3630] bg-[#101412]">
          <div className="flex flex-1 flex-wrap">
            {TABS.map((t) => <button key={t.id} onClick={() => setUi({ panel: t.id })} className={cn('px-3 py-2 text-[11px] uppercase tracking-[0.15em] transition-colors', cur === t.id ? 'bg-[#e3a23c]/15 text-[#f0b858] shadow-[inset_0_-2px_0_#e3a23c]' : 'text-[#7d8a82] hover:text-[#cdd6d0]')}>{t.label}</button>)}
          </div>
          <button onClick={close} className="px-4 py-2 text-[#7d8a82] hover:text-white">✕</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {cur === 'character' && <CharacterTab />}
          {cur === 'inventory' && <InventoryTab />}
          {cur === 'skills' && <SkillsTab />}
          {cur === 'perks' && <PerksTab />}
          {cur === 'quests' && <QuestsTab />}
          {cur === 'map' && <MapTab />}
          {cur === 'factions' && <FactionsTab />}
          {cur === 'companions' && <CompanionsTab />}
          {cur === 'archive' && <ArchiveTab />}
          {cur === 'settings' && <SettingsPanel />}
        </div>
      </div>
    </div>
  );
}

function CharacterTab() {
  const g = useGame();
  const c = g.character;
  const need = xpForLevel(c.level);
  const hp = g.maxHp(), carry = g.carryCap(), w = g.weight();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title={`${c.name} · уровень ${c.level}`}>
        <Bar value={c.xp} max={need} color="#6ab0ff" label="Опыт" />
        <div className="mt-2 flex gap-2 text-xs"><Tag>Очки навыков {c.skillPoints}</Tag><Tag color="#5fd9a0">Очки перков {c.perkPoints}</Tag><Tag color="#9fb0a6">{g.character.gender === 'м' ? 'Мужчина' : 'Женщина'}</Tag></div>
        <div className="mt-4 space-y-1">
          {SPECIAL_KEYS.map((k) => (
            <div key={k} className="flex items-center justify-between border-b border-[#1d2420] py-1">
              <div><span className="text-[#e3a23c]">{k}</span> <span className="text-sm">{SPECIAL_INFO[k].name}</span><div className="text-[10px] text-[#7d8a82]">{SPECIAL_INFO[k].desc}</div></div>
              <div className="text-2xl text-[#e8dcc4]">{c.special[k]}</div>
            </div>
          ))}
        </div>
      </Panel>
      <div className="space-y-4">
        <Panel title="Производные показатели">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <Stat l="Здоровье" v={`${Math.round(g.hp)} / ${hp}`} /><Stat l="Грузоподъёмность" v={`${w.toFixed(1)} / ${carry} кг`} />
            <Stat l="Очки действий" v={String(8 + Math.floor(c.special.AGI / 2) + (g.hasPerk('fast_reflex') ? 2 : 0))} /><Stat l="Шанс крита" v={`${(3 + c.special.LCK * 1.2).toFixed(1)}%`} />
            <Stat l="Бросок / хват" v={`до ${25 + c.special.STR * 8} кг`} /><Stat l="Скорость" v={`${(3.8 * (1 + (c.special.AGI - 5) * 0.025)).toFixed(1)} м/с`} />
            <Stat l="Броня" v={g.equipped.armor ? `${Math.round((ITEMS[g.equipped.armor].armor ?? 0) * 100)}%` : '0%'} /><Stat l="Карма" v={g.karma >= 0 ? `+${g.karma}` : String(g.karma)} />
            <Stat l="Голод / жажда" v={`${Math.round(g.hunger)}% / ${Math.round(g.thirst)}%`} /><Stat l="Кредиты" v={String(g.credits)} />
          </div>
        </Panel>
        <Panel title="Перки">
          {c.perks.length === 0 ? <div className="text-sm text-[#7d8a82]">Пока нет перков. Новый перк — каждые 2 уровня.</div> : <div className="flex flex-wrap gap-1.5">{c.perks.map((p) => <Tag key={p} color="#5fd9a0">{PERKS.find((x) => x.id === p)?.name}</Tag>)}</div>}
        </Panel>
      </div>
    </div>
  );
}
const Stat = ({ l, v }: { l: string; v: string }) => <div className="border border-[#1d2420] bg-[#101412] px-2 py-1"><div className="text-[10px] uppercase tracking-wider text-[#7d8a82]">{l}</div><div className="text-[#e8dcc4]">{v}</div></div>;

function SkillsTab() {
  const g = useGame();
  const cap = skillCap(g.character.perks);
  return (
    <div>
      <div className="mb-3 flex items-center gap-3 text-sm"><Tag>Очки навыков: {g.character.skillPoints}</Tag><span className="text-[11px] text-[#7d8a82]">Ранг даёт +2. Цена растёт (1→2→3…). Потолок {cap}{cap === 80 ? ' без перка «Мастер своего дела»' : ''}. ★ — фаворит (+20).</span></div>
      <div className="grid gap-2 md:grid-cols-2">
        {SKILLS.map((s) => {
          const v = g.skill(s.key);
          const cost = g.skillCost(s.key);
          const capped = v >= cap;
          return (
            <div key={s.key} className="flex items-center gap-3 border border-[#1d2420] bg-[#101412] p-2">
              <div className="flex-1"><div className="flex justify-between text-sm"><span>{g.character.tags.includes(s.key) && <span className="text-[#e3a23c]">★ </span>}{s.name}</span><span className="text-[#e8dcc4]">{v}</span></div><Bar value={Math.min(100, v)} color="#5fd9a0" h={4} /><div className="mt-1 text-[10px] text-[#7d8a82]">{s.desc}</div></div>
              <Btn disabled={capped || g.character.skillPoints < cost} onClick={() => g.spendSkill(s.key)} className="px-2" title={capped ? (cap === 80 ? 'Предел 80 — нужен перк «Мастер своего дела»' : 'Навык максимален') : `Стоимость: ${cost} очко(а)`}>{capped ? (cap === 80 ? '80' : 'MAX') : `+${cost}`}</Btn>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PerksTab() {
  const g = useGame();
  const c = g.character;
  return (
    <div>
      <div className="mb-3"><Tag color="#5fd9a0">Очки перков: {c.perkPoints}</Tag></div>
      <div className="grid gap-2 md:grid-cols-2">
        {PERKS.map((p) => {
          const has = c.perks.includes(p.id);
          const reqs: string[] = [];
          if (c.level < p.level) reqs.push(`Ур. ${p.level}`);
          for (const k of Object.keys(p.req || {}) as (keyof typeof c.special)[]) if (c.special[k] < (p.req as any)[k]) reqs.push(`${k} ${(p.req as any)[k]}`);
          if (p.skill && g.skill(p.skill[0]) < p.skill[1]) reqs.push(`${SKILLS.find((s) => s.key === p.skill![0])!.name} ${p.skill[1]}`);
          return (
            <div key={p.id} className={cn('border p-2', has ? 'border-[#5fd9a0]/60 bg-[#5fd9a0]/5' : 'border-[#1d2420] bg-[#101412]')}>
              <div className="flex items-center justify-between"><span className="text-[#e8dcc4]">{p.name}</span>{has ? <Tag color="#5fd9a0">получен</Tag> : <Btn disabled={c.perkPoints < 1 || reqs.length > 0} onClick={() => g.takePerk(p.id)}>Взять</Btn>}</div>
              <div className="mt-1 text-xs text-[#9fb0a6]">{p.desc}</div>
              {!has && reqs.length > 0 && <div className="mt-1 text-[10px] text-[#d8452f]">Требуется: {reqs.join(', ')}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function InventoryTab() {
  const g = useGame();
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [q, setQ] = useState(''); const [sort, setSort] = useState<'name' | 'weight' | 'value'>('name'); const [cat, setCat] = useState<ItemCat | 'all'>('all');
  const [sel, setSel] = useState<string | null>(null); const [qty, setQty] = useState(1);
  const items = useMemo(() => {
    let a = g.inventory.filter((s) => ITEMS[s.id] && (cat === 'all' || ITEMS[s.id].cat === cat) && ITEMS[s.id].name.toLowerCase().includes(q.toLowerCase()));
    a = [...a].sort((x, y) => sort === 'name' ? ITEMS[x.id].name.localeCompare(ITEMS[y.id].name) : sort === 'weight' ? ITEMS[y.id].weight * y.qty - ITEMS[x.id].weight * x.qty : ITEMS[y.id].value - ITEMS[x.id].value);
    return a;
  }, [g.inventory, q, sort, cat]);
  const cur = sel && g.inventory.find((s) => s.id === sel) ? ITEMS[sel] : null;
  const stack = sel ? g.inventory.find((s) => s.id === sel) : null;
  const eqW = g.equipped.weapon ? ITEMS[g.equipped.weapon].weapon : null;
  const over = g.weight() > g.carryCap();
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск…" className="w-40 border border-[#2a3630] bg-black/50 px-2 py-1 text-sm outline-none focus:border-[#e3a23c]" />
          <select value={sort} onChange={(e) => setSort(e.target.value as any)} className="border border-[#2a3630] bg-black/60 px-2 py-1 text-sm"><option value="name">По имени</option><option value="weight">По весу</option><option value="value">По цене</option></select>
          <Btn variant={view === 'grid' ? 'amber' : 'default'} onClick={() => setView('grid')}>Сетка</Btn><Btn variant={view === 'list' ? 'amber' : 'default'} onClick={() => setView('list')}>Список</Btn>
          <div className={cn('ml-auto text-sm', over ? 'text-[#d8452f]' : 'text-[#9fb0a6]')}>Вес {g.weight().toFixed(1)} / {g.carryCap()} кг · Кредиты {g.credits}</div>
        </div>
        <div className="mb-2 flex flex-wrap gap-1">{(Object.keys(CATS) as (ItemCat | 'all')[]).map((c) => <button key={c} onClick={() => setCat(c)} className={cn('border px-2 py-0.5 text-[10px] uppercase tracking-wider', cat === c ? 'border-[#e3a23c] text-[#f0b858]' : 'border-[#2a3630] text-[#7d8a82]')}>{CATS[c]}</button>)}</div>
        <div className={cn(view === 'grid' ? 'grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5' : 'flex flex-col gap-1')}>
          {items.map((s) => {
            const d = ITEMS[s.id]; const eq = g.equipped.weapon === s.id || g.equipped.armor === s.id;
            return (
              <div key={s.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/item', s.id)} onClick={() => { setSel(s.id); setQty(1); }} className={cn('cursor-pointer border p-2 text-xs transition-colors', sel === s.id ? 'border-[#e3a23c] bg-[#e3a23c]/10' : 'border-[#1d2420] bg-[#101412] hover:border-[#5a6a60]', view === 'list' && 'flex items-center justify-between', view === 'grid' && 'flex aspect-square flex-col justify-between')}>
                <div className="leading-4 text-[#e8dcc4]">{d.name}{eq && <span className="text-[#5fd9a0]"> ●</span>}</div>
                <div className="flex justify-between text-[#7d8a82]"><span>{CATS[d.cat]}</span><span>×{s.qty} · {(d.weight * s.qty).toFixed(1)}кг</span></div>
              </div>
            );
          })}
          {items.length === 0 && <div className="col-span-full py-8 text-center text-sm text-[#7d8a82]">Пусто</div>}
        </div>
        <div className="mt-3 border-t border-[#2a3630] pt-2">
          <div className="mb-1 text-[10px] uppercase tracking-widest text-[#7d8a82]">Быстрые слоты (перетащите предмет)</div>
          <div className="flex gap-1">{g.hotbar.map((id, i) => (
            <div key={i} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const it = e.dataTransfer.getData('text/item'); if (it) g.setHotbar(i, it); }} onClick={() => g.setHotbar(i, null)} title="Клик — очистить" className="flex h-12 w-16 flex-col items-center justify-center border border-dashed border-[#2a3630] bg-[#101412] text-[10px] text-[#9fb0a6]"><span className="text-[#7d8a82]">{i + 1}</span>{id ? ITEMS[id]?.name.slice(0, 12) : '—'}</div>
          ))}</div>
        </div>
      </div>
      <Panel title={cur ? cur.name : 'Предмет'} className="h-fit">
        {!cur && <div className="text-sm text-[#7d8a82]">Выберите предмет.</div>}
        {cur && stack && (
          <div className="space-y-2 text-sm">
            <div className="flex gap-1.5"><Tag>{CATS[cur.cat]}</Tag><Tag color="#9fb0a6">{cur.weight} кг</Tag><Tag color="#9fb0a6">{cur.value} кр.</Tag></div>
            <p className="text-xs leading-5 text-[#b8c4bc]">{cur.desc}</p>
            {cur.weapon && (
              <div className="space-y-0.5 border border-[#1d2420] p-2 text-xs">
                <Cmp l="Урон" a={cur.weapon.dmg * cur.weapon.pellets} b={eqW && g.equipped.weapon !== sel ? eqW.dmg * eqW.pellets : undefined} />
                {cur.weapon.kind === 'gun' && <><Cmp l="Скорость пули, м/с" a={cur.weapon.vel} b={eqW && g.equipped.weapon !== sel ? eqW.vel : undefined} /><Cmp l="Темп, выстр/мин" a={cur.weapon.rpm} b={eqW && g.equipped.weapon !== sel ? eqW.rpm : undefined} /><Cmp l="Магазин" a={cur.weapon.mag} /><Cmp l="Разброс, °" a={cur.weapon.spread} inv /><Cmp l="Бронепробитие" a={Math.round(cur.weapon.pen * 100)} /><div className="text-[#7d8a82]">Масса пули: {(cur.weapon.bm * 1000).toFixed(1)} г · ОД: {cur.weapon.ap}</div></>}
              </div>
            )}
            {cur.armor !== undefined && <div className="text-xs">Защита: <span className="text-[#5fd9a0]">{Math.round(cur.armor * 100)}%</span>{g.equipped.armor && g.equipped.armor !== sel && <span className="text-[#7d8a82]"> (сейчас {Math.round((ITEMS[g.equipped.armor].armor ?? 0) * 100)}%)</span>}</div>}
            <div className="flex flex-wrap gap-1.5">
              {(cur.weapon || cur.armor) && <Btn variant="amber" onClick={() => g.equip(cur.id)}>Экипировать</Btn>}
              {(cur.cat === 'med' || cur.cat === 'food' || cur.cat === 'water' || cur.id === 'data_shard' || cur.id === 'archon_fragment') && <Btn variant="amber" onClick={() => g.useItem(cur.id)}>Использовать</Btn>}
            </div>
            <div className="flex items-center gap-1.5 border-t border-[#1d2420] pt-2">
              <input type="number" min={1} max={stack.qty} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(stack.qty, parseInt(e.target.value) || 1)))} className="w-16 border border-[#2a3630] bg-black/50 px-1 py-0.5 text-sm" />
              <Btn variant="danger" onClick={() => { engine.dropItem(cur.id, qty); }}>Выбросить{stack.qty > 1 ? ` ×${qty}` : ''}</Btn>
              {stack.qty > 1 && <Btn variant="ghost" onClick={() => setQty(Math.floor(stack.qty / 2) || 1)}>½ стека</Btn>}
            </div>
            <div className="flex flex-wrap gap-1">{g.hotbar.map((_, i) => <button key={i} onClick={() => g.setHotbar(i, cur.id)} className="border border-[#2a3630] px-2 py-0.5 text-[11px] text-[#9fb0a6] hover:border-[#e3a23c]">→{i + 1}</button>)}</div>
          </div>
        )}
      </Panel>
    </div>
  );
}
function Cmp({ l, a, b, inv }: { l: string; a: number; b?: number; inv?: boolean }) {
  const d = b === undefined ? 0 : a - b;
  const good = inv ? d < 0 : d > 0;
  return <div className="flex justify-between"><span className="text-[#7d8a82]">{l}</span><span>{a}{b !== undefined && d !== 0 && <span className={good ? 'text-[#5fd9a0]' : 'text-[#d8452f]'}> ({d > 0 ? '+' : ''}{Math.round(d * 100) / 100})</span>}</span></div>;
}

function QuestsTab() {
  const g = useGame();
  const ids = Object.keys(g.quests);
  const [sel, setSel] = useState<string | null>(ids[0] ?? null);
  const q = sel ? g.quests[sel] : null;
  const OUT: Record<string, string> = { restored: 'Энергия возвращена Шлюзу — ценой Инкубатора', cut: 'Комплекс отключён полностью', shared: 'Компромисс с ядром: питание поделено', stolen: 'Энергия присвоена вами', delivered: 'Деталь доставлена', archive: 'Секретный архив прочитан' };
  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <div className="space-y-1.5">
        {ids.length === 0 && <div className="text-sm text-[#7d8a82]">Журнал пуст. Поговорите с жителями Тихого Шлюза.</div>}
        {ids.map((id) => <button key={id} onClick={() => setSel(id)} className={cn('w-full border p-2 text-left', sel === id ? 'border-[#e3a23c] bg-[#e3a23c]/10' : 'border-[#1d2420] bg-[#101412]')}><div className="text-sm text-[#e8dcc4]">{questTitle(id)}</div><div className="mt-0.5 flex gap-1"><Tag color="#9fb0a6">{questCat(id)}</Tag><Tag color={g.quests[id].status === 'active' ? '#e3a23c' : g.quests[id].status === 'done' ? '#5fd9a0' : '#d8452f'}>{g.quests[id].status === 'active' ? 'активно' : g.quests[id].status === 'done' ? 'выполнено' : 'провалено'}</Tag></div></button>)}
      </div>
      {q && sel && (
        <Panel title={questTitle(sel)}>
          <p className="mb-3 text-sm leading-6 text-[#b8c4bc]">{questDesc(sel)}</p>
          {sel.startsWith('proc_') && (g as any).procQuests?.[sel] && (
            <div className="mb-3 flex flex-wrap gap-2 text-[11px]">
              <Tag color="#e3a23c">Сложность {((g as any).procQuests[sel].diff)} </Tag>
              <Tag color="#7aa8ff">{(g as any).procQuests[sel].target.x}, {(g as any).procQuests[sel].target.z}</Tag>
              <Tag color="#5fd9a0">{(g as any).procQuests[sel].reward.map((r: any) => `${r.id}×${r.qty}`).join(', ')}</Tag>
            </div>
          )}
          <div className="space-y-2">{q.notes.map((n, i) => <div key={i} className={cn('border-l-2 pl-2 text-sm', i === q.notes.length - 1 && q.status === 'active' ? 'border-[#e3a23c] text-[#f0d8a8]' : 'border-[#2a3630] text-[#9fb0a6]')}>{n}</div>)}</div>
          {q.outcome && <div className="mt-3 border border-[#5fd9a0]/40 bg-[#5fd9a0]/5 p-2 text-sm text-[#8fe8c0]">Итог: {OUT[q.outcome] ?? q.outcome}</div>}
          {sel === 'darkgrid' && q.status === 'active' && (
            <div className="mt-4 border-t border-[#2a3630] pt-2 text-[11px] leading-5 text-[#7d8a82]">Способы попасть на Ω-3: ключ-карта (курьер у склада) · взлом терминала · отмычки · тонкая стена с востока (взрывоопасные бочки у ограды — можно перекатить!) · договориться с Ленцем. Внутри — пять вариантов решения.</div>
          )}
        </Panel>
      )}
    </div>
  );
}

function MapTab() {
  const hud = useHud(); const g = useGame();
  const ref = useRef<HTMLCanvasElement>(null);
  const [ctr, setCtr] = useState({ x: hud.px, z: hud.pz }); const [scale, setScale] = useState(3.5);
  const [sel, setSel] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const W = 720, H = 500;
  const areas = useMemo(() => areasNear(ctr.x, ctr.z, 3), [Math.round(ctr.x / 100), Math.round(ctr.z / 100)]);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const gx = c.getContext('2d')!; const cell = 8;
    gx.fillStyle = '#050706'; gx.fillRect(0, 0, W, H);
    const known = areas.filter((a) => g.discovered.includes(a.id));
    for (let j = 0; j < H; j += cell) for (let i = 0; i < W; i += cell) {
      const wx = ctr.x + (i + cell / 2 - W / 2) * scale, wz = ctr.z + (j + cell / 2 - H / 2) * scale;
      const near = Math.hypot(wx - hud.px, wz - hud.pz) < 600 || known.some((a) => Math.hypot(wx - a.x, wz - a.z) < 350);
      if (!near) continue;
      const h = heightAt(wx, wz);
      const s = Math.max(0, Math.min(1, (h + 20) / 90));
      gx.fillStyle = `rgb(${30 + s * 70},${38 + s * 70},${32 + s * 55})`; gx.fillRect(i, j, cell, cell);
    }
    gx.strokeStyle = '#1b2620'; gx.lineWidth = 1;
    for (let k = 0; k < 20; k++) { const x = (Math.round((ctr.x - (W / 2) * scale) / 200) + k) * 200; const sx = (x - ctr.x) / scale + W / 2; gx.beginPath(); gx.moveTo(sx, 0); gx.lineTo(sx, H); gx.stroke(); }
    for (let k = 0; k < 20; k++) { const z = (Math.round((ctr.z - (H / 2) * scale) / 200) + k) * 200; const sy = (z - ctr.z) / scale + H / 2; gx.beginPath(); gx.moveTo(0, sy); gx.lineTo(W, sy); gx.stroke(); }
    const toS = (x: number, z: number) => [(x - ctr.x) / scale + W / 2, (z - ctr.z) / scale + H / 2];
    gx.font = '11px monospace';
    for (const a of known) { const [x, y] = toS(a.x, a.z); gx.fillStyle = a.kind === 'settlement' ? '#5fd9a0' : '#c0a060'; gx.fillRect(x - 5, y - 5, 10, 10); if (sel === a.id) { gx.strokeStyle = '#fff'; gx.strokeRect(x - 8, y - 8, 16, 16); } gx.fillStyle = '#cdd6d0'; gx.fillText(a.name, x + 9, y + 4); }
    for (const m of hud.markers) { const [x, y] = toS(m.x, m.z); gx.fillStyle = '#e3a23c'; gx.save(); gx.translate(x, y); gx.rotate(0.785); gx.fillRect(-5, -5, 10, 10); gx.restore(); gx.fillText(m.label, x + 9, y - 6); }
    const [px, py] = toS(hud.px, hud.pz);
    gx.save(); gx.translate(px, py); gx.rotate(-hud.yaw); gx.fillStyle = '#fff'; gx.beginPath(); gx.moveTo(0, -9); gx.lineTo(6, 7); gx.lineTo(-6, 7); gx.closePath(); gx.fill(); gx.restore();
    gx.fillStyle = '#7d8a82'; gx.fillText(`масштаб 1 пикс = ${scale.toFixed(1)} м · неисследованное скрыто туманом`, 8, H - 8);
  }, [ctr, scale, areas, g.discovered, hud.px, hud.pz, hud.yaw, hud.markers, sel]);
  const selA = areas.find((a) => a.id === sel);
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_260px]">
      <div>
        <canvas ref={ref} width={W} height={H} className="w-full cursor-grab border border-[#2a3630]"
          onMouseDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; }}
          onMouseMove={(e) => { if (!drag.current) return; const k = W / (e.currentTarget.clientWidth || W); setCtr((c) => ({ x: c.x - (e.clientX - drag.current!.x) * k * scale, z: c.z - (e.clientY - drag.current!.y) * k * scale })); drag.current = { x: e.clientX, y: e.clientY }; }}
          onMouseUp={() => (drag.current = null)} onMouseLeave={() => (drag.current = null)}
          onWheel={(e) => setScale((s) => Math.max(1, Math.min(14, s * (e.deltaY > 0 ? 1.15 : 0.87))))}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect(); const k = W / r.width;
            const wx = ctr.x + ((e.clientX - r.left) * k - W / 2) * scale, wz = ctr.z + ((e.clientY - r.top) * k - H / 2) * scale;
            const f = areas.filter((a) => g.discovered.includes(a.id)).sort((a, b) => Math.hypot(a.x - wx, a.z - wz) - Math.hypot(b.x - wx, b.z - wz))[0];
            setSel(f && Math.hypot(f.x - wx, f.z - wz) < 14 * scale ? f.id : null);
          }} />
        <div className="mt-2 flex gap-2"><Btn onClick={() => setCtr({ x: hud.px, z: hud.pz })}>К игроку</Btn><Btn onClick={() => setScale((s) => Math.max(1, s / 1.4))}>＋</Btn><Btn onClick={() => setScale((s) => Math.min(14, s * 1.4))}>−</Btn></div>
      </div>
      <Panel title="Локация">
        {!selA && <div className="text-xs leading-5 text-[#7d8a82]">Мир бесконечен. Новые места открываются при приближении. Нажмите на изученное место на карте.</div>}
        {selA && (
          <div className="space-y-2 text-sm">
            <div className="text-[#e8dcc4]">{selA.name}</div>
            <div className="flex gap-1"><Tag>{selA.kind === 'settlement' ? 'поселение' : selA.kind === 'bunker' ? 'комплекс' : selA.kind === 'ruin' ? 'руины' : 'тайник'}</Tag><Tag color="#9fb0a6">{Math.round(Math.hypot(selA.x - hud.px, selA.z - hud.pz))} м</Tag></div>
            {selA.kind === 'settlement' && <Btn variant="amber" disabled={hud.threat > 0} onClick={() => { engine.travelTo(selA.x, selA.z + 14, Math.hypot(selA.x - hud.px, selA.z - hud.pz)); }}>Быстрое перемещение</Btn>}
            <div className="text-[10px] text-[#7d8a82]">Быстрый переход ведёт только в изученные поселения; стоит игрового времени и голода.</div>
          </div>
        )}
      </Panel>
    </div>
  );
}

function FactionsTab() {
  const g = useGame();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {(Object.keys(FACTIONS) as FactionKey[]).map((k) => (
        <Panel key={k} title={FACTIONS[k].name}>
          <div className="mb-2 flex items-center justify-between text-sm"><span style={{ color: FACTIONS[k].color }}>{repTitle(g.rep[k])}</span><span className="text-[#e8dcc4]">{g.rep[k]}</span></div>
          <div className="relative h-2 bg-black/60"><div className="absolute left-1/2 top-0 h-full w-px bg-[#7d8a82]" /><div className="absolute top-0 h-full" style={{ background: FACTIONS[k].color, left: g.rep[k] >= 0 ? '50%' : `${50 + g.rep[k] / 2}%`, width: `${Math.abs(g.rep[k]) / 2}%` }} /></div>
          <p className="mt-3 text-xs leading-5 text-[#9fb0a6]">{FACTIONS[k].desc}</p>
        </Panel>
      ))}
      <Panel title="Репутация и карма" className="md:col-span-2">
        <p className="text-sm text-[#b8c4bc]">Карма: <span style={{ color: karmaColor(g.karma) }}>{g.karma >= 0 ? `+${g.karma}` : g.karma} · {karmaName(g.karma)}</span>. Репутация контекстна: для одних вы герой, для других — преступник. Каждое решение запоминается — и помнят все.</p>
        <p className="mt-1 text-[11px] text-[#7d8a82]">{karmaHint(g.karma)}</p>
      </Panel>
    </div>
  );
}

function CompanionsTab() {
  const g = useGame(); const c = g.companion;
  return (
    <Panel title="Мира Ветрова — следопыт-техник">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 text-sm">
          <div className="flex gap-1.5"><Tag color={c.recruited ? '#5fd9a0' : '#9fb0a6'}>{c.recruited ? 'в отряде' : c.met ? 'в Тихом Шлюзе' : 'не встречена'}</Tag><Tag>отношение {c.rel}</Tag></div>
          <Bar value={Math.max(0, c.rel + 50)} max={150} color={c.rel >= 0 ? '#5fd9a0' : '#d8452f'} label="Доверие" />
          <p className="text-xs leading-5 text-[#b8c4bc]">Бывший техник дронов. Её мать работала в Инкубаторе Эйдос и перестала выходить на связь одиннадцать лет назад. Мира молчалива, стреляет метко и не прощает вранья.</p>
        </div>
        <div className="text-xs leading-5 text-[#9fb0a6]">
          <div className="mb-1 text-[#e3a23c]">Возможности</div>
          · Сражается рядом, прикрывает огнём<br />· +10 к Взлому систем, пока она рядом<br />· Реагирует на ваши решения (энергия, убийства, ложь)<br />· Может получить ранение и выйти из боя на 35 с<br />· Может покинуть вас, если доверие упадёт слишком низко
        </div>
      </div>
    </Panel>
  );
}

function ArchiveTab() {
  const g = useGame();
  const [sel, setSel] = useState<string | null>(g.codex[0] ?? null);
  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <div className="space-y-1.5">{g.codex.length === 0 && <div className="text-sm text-[#7d8a82]">Архив пуст. Читайте терминалы и находите носители данных.</div>}{g.codex.map((id) => <button key={id} onClick={() => setSel(id)} className={cn('w-full border p-2 text-left text-sm', sel === id ? 'border-[#e3a23c] bg-[#e3a23c]/10' : 'border-[#1d2420] bg-[#101412]')}>{CODEX[id]?.title}</button>)}</div>
      {sel && CODEX[sel] && <Panel title={CODEX[sel].title}><p className="text-sm leading-6 text-[#b8c4bc]">{CODEX[sel].text}</p></Panel>}
    </div>
  );
}

function Slider({ l, v, min, max, step, onChange, fmt }: { l: string; v: number; min: number; max: number; step: number; onChange: (n: number) => void; fmt?: (n: number) => string }) {
  return <label className="flex items-center justify-between gap-3 text-sm"><span className="w-44 text-[#9fb0a6]">{l}</span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => onChange(parseFloat(e.target.value))} className="flex-1" /><span className="w-12 text-right text-[#e8dcc4]">{fmt ? fmt(v) : v}</span></label>;
}

export function SettingsPanel({ onClose }: { onClose?: () => void }) {
  const s = useGame((x) => x.settings); const up = useGame((x) => x.updateSettings);
  const [cap, setCap] = useState<string | null>(null);
  useEffect(() => {
    if (!cap) return;
    const h = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.code !== 'Escape') up({ bindings: { ...s.bindings, [cap]: e.code } }); setCap(null); };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [cap, s.bindings, up]);
  const body = (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-2.5">
        <div className="text-[11px] uppercase tracking-widest text-[#e3a23c]">Графика</div>
        <div className="flex gap-1.5">{(['low', 'medium', 'high', 'ultra'] as const).map((q) => <Btn key={q} variant={s.quality === q ? 'amber' : 'default'} onClick={() => up({ quality: q })}>{{ low: 'Низкое', medium: 'Среднее', high: 'Высокое', ultra: 'Ультра' }[q]}</Btn>)}</div>
        <div className="text-[10px] text-[#7d8a82]">Качество влияет на тени, дальность прорисовки, MSAA и разрешение. «Низкое» отключает постобработку.</div>
        <Slider l="Поле зрения" v={s.fov} min={60} max={110} step={1} onChange={(n) => up({ fov: n })} />
        <div className="text-[11px] uppercase tracking-widest text-[#e3a23c]">Кинематографичная картинка</div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.postfx} onChange={(e) => up({ postfx: e.target.checked })} />Постобработка (HDR, цветокор, виньетка)</label>
        <Slider l="Свечение (bloom)" v={s.bloom} min={0} max={1} step={0.05} onChange={(n) => up({ bloom: n })} fmt={(n) => (n === 0 ? 'выкл' : `${Math.round(n * 100)}%`)} />
        <Slider l="Плёночное зерно" v={s.grain} min={0} max={1} step={0.05} onChange={(n) => up({ grain: n })} fmt={(n) => (n === 0 ? 'выкл' : `${Math.round(n * 100)}%`)} />
        <Slider l="Хром. аберрация" v={s.aberration} min={0} max={1} step={0.05} onChange={(n) => up({ aberration: n })} fmt={(n) => (n === 0 ? 'выкл' : `${Math.round(n * 100)}%`)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.dynRes} onChange={(e) => up({ dynRes: e.target.checked })} />Динамическое разрешение (держит ~60 FPS)</label>
        <div className="text-[11px] uppercase tracking-widest text-[#e3a23c]">Мышь</div>
        <Slider l="Чувствительность" v={s.sens} min={0.2} max={3} step={0.05} onChange={(n) => up({ sens: n })} fmt={(n) => n.toFixed(2)} />
        <Slider l="При прицеливании" v={s.adsSens} min={0.2} max={2} step={0.05} onChange={(n) => up({ adsSens: n })} fmt={(n) => n.toFixed(2)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.invertY} onChange={(e) => up({ invertY: e.target.checked })} /> Инверсия оси Y</label>
        <div className="text-[11px] uppercase tracking-widest text-[#e3a23c]">Звук</div>
        <Slider l="Общая" v={s.master} min={0} max={1} step={0.05} onChange={(n) => up({ master: n })} fmt={(n) => Math.round(n * 100) + '%'} />
        <Slider l="Музыка" v={s.music} min={0} max={1} step={0.05} onChange={(n) => up({ music: n })} fmt={(n) => Math.round(n * 100) + '%'} />
        <Slider l="Эффекты" v={s.sfx} min={0} max={1} step={0.05} onChange={(n) => up({ sfx: n })} fmt={(n) => Math.round(n * 100) + '%'} />
        <Slider l="Окружение" v={s.ambient} min={0} max={1} step={0.05} onChange={(n) => up({ ambient: n })} fmt={(n) => Math.round(n * 100) + '%'} />
        <div className="text-[11px] uppercase tracking-widest text-[#e3a23c]">Игра</div>
        <div className="flex items-center gap-2 text-sm"><span className="text-[#9fb0a6]">Выживание:</span>{(['off', 'light', 'normal'] as const).map((m) => <Btn key={m} variant={s.survival === m ? 'amber' : 'default'} onClick={() => up({ survival: m })}>{{ off: 'Выкл', light: 'Лёгкое', normal: 'Обычное' }[m]}</Btn>)}</div>
        <Slider l="Тряска камеры" v={s.shake} min={0} max={1} step={0.1} onChange={(n) => up({ shake: n })} fmt={(n) => (n === 0 ? 'выкл' : `${Math.round(n * 100)}%`)} />
        <Slider l="Покачивание при ходьбе" v={s.bob} min={0} max={1} step={0.1} onChange={(n) => up({ bob: n })} fmt={(n) => (n === 0 ? 'выкл' : `${Math.round(n * 100)}%`)} />
        {(['minimap', 'compass', 'markers', 'autosave'] as const).map((k) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s[k]} onChange={(e) => up({ [k]: e.target.checked } as any)} />{{ minimap: 'Мини-карта', compass: 'Компас', markers: 'Маркеры заданий', autosave: 'Автосохранение' }[k]}</label>)}
        <div className="border border-[#1d2420] p-2 text-[10px] leading-4 text-[#7d8a82]">Сохранения хранятся локально (IndexedDB, контрольные суммы, резервная копия). Облачные копии и Зал славы — через PostgreSQL: «Продолжить» в главном меню или «Пауза → Облако».</div>
      </div>
      <div>
        <div className="mb-2 text-[11px] uppercase tracking-widest text-[#e3a23c]">Управление (клик — переназначить)</div>
        <div className="space-y-1">
          {Object.keys(DEFAULT_BINDINGS).map((k) => (
            <div key={k} className="flex items-center justify-between border-b border-[#1d2420] py-0.5 text-sm"><span className="text-[#9fb0a6]">{BIND_LABELS[k]}</span><button onClick={() => setCap(k)} className={cn('w-28 border px-2 py-0.5 text-xs', cap === k ? 'border-[#e3a23c] text-[#f0b858] pulse2' : 'border-[#2a3630] text-[#e8dcc4] hover:border-[#5a6a60]')}>{cap === k ? 'нажмите клавишу…' : s.bindings[k].replace('Key', '').replace('Left', '')}</button></div>
          ))}
        </div>
        <Btn className="mt-3" onClick={() => up({ bindings: { ...DEFAULT_BINDINGS } })}>Сбросить по умолчанию</Btn>
      </div>
    </div>
  );
  return onClose ? <Panel title="Настройки" right={<button onClick={onClose} className="text-[#7d8a82] hover:text-white">✕</button>}>{body}</Panel> : body;
}

function PauseMenu() {
  const g = useGame(); const [view, setView] = useState<'main' | 'save' | 'settings' | 'cloud'>('main');
  const [msg, setMsg] = useState('');
  const doSave = async (slot: string) => { const ok = await engine.save(slot); setMsg(ok ? 'Сохранено' : 'Ошибка сохранения'); };
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/75">
      <div className="scan relative w-[460px] max-w-[94vw]">
        {view === 'main' && (
          <Panel title="Пауза">
            <div className="flex flex-col gap-2">
              <Btn variant="amber" onClick={() => g.closeUi()}>Продолжить</Btn>
              <Btn onClick={() => setView('save')}>Сохранить игру</Btn>
              <Btn onClick={() => setView('cloud')}>☁ Облако и Зал славы</Btn>
              <Btn onClick={() => setView('settings')}>Настройки</Btn>
              <Btn onClick={() => { engine.photoMode(); }}>📷 Фоторежим (F10)</Btn>
              <Btn onClick={() => { engine.save('auto'); engine.stop(); g.closeUi(); g.setPhase('menu'); }}>Выйти в главное меню</Btn>
              <div className="mt-2 text-center text-[10px] text-[#7d8a82]">{useHud.getState().backend} · Автосохранение: {g.settings.autosave ? 'вкл.' : 'выкл.'}</div>
            </div>
          </Panel>
        )}
        {view === 'save' && (
          <Panel title="Сохранение" right={<button onClick={() => setView('main')}>✕</button>}>
            <div className="flex flex-col gap-2">{['slot1', 'slot2', 'slot3'].map((s, i) => <Btn key={s} onClick={() => doSave(s)}>Слот {i + 1}</Btn>)}<div className="text-center text-xs text-[#5fd9a0]">{msg}</div></div>
          </Panel>
        )}
        {view === 'cloud' && (
          <Panel title="Облако и Зал славы" right={<button onClick={() => setView('main')}>✕</button>}>
            <div className="max-h-[60vh] overflow-y-auto">
              <SubmitRun outcome="retired" />
              <CloudSaves />
            </div>
          </Panel>
        )}
        {view === 'settings' && <div className="w-[680px] max-w-[94vw] -translate-x-[110px]"><SettingsPanel onClose={() => setView('main')} /></div>}
      </div>
    </div>
  );
}
