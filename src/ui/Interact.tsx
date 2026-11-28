import { useEffect, useState } from 'react';
import { SubmitRun } from './Cloud';
import { useGame } from '@/game/store';
import { ITEMS, RECIPES, SKILLS, WEAPON_IDS } from '@/game/data';
import { wearBand, repairCost } from '@/game/durability';
import { sleepCost, radScrubCost, repairCreditCost, trainCost } from '@/game/economy';
import { getDialogue, getTerminal, STOCK, type DOpt } from '@/game/content';
import { ctx } from '@/game/ctx';
import { engine } from '@/game/engine';
import { listSaves, type SaveMeta } from '@/game/save';
import { Btn, Panel, Tag } from './kit';
import { Menus } from './Panels';
import { cn } from '@/utils/cn';

const Modal = ({ children, title, onClose, wide, bottom }: { children: React.ReactNode; title?: string; onClose?: () => void; wide?: boolean; bottom?: boolean }) => (
  <div className={cn('pointer-events-auto absolute inset-0 z-20 flex justify-center bg-black/60 p-3', bottom ? 'items-end' : 'items-center')}>
    <div className={cn('scan relative w-full', wide ? 'max-w-5xl' : 'max-w-2xl')}>
      <Panel title={title} right={onClose && <button onClick={onClose} className="text-[#7d8a82] hover:text-white">✕ Esc</button>}>{children}</Panel>
    </div>
  </div>
);

// ---------------- ДИАЛОГ ----------------
function DialogueView() {
  const g = useGame();
  const d = g.ui.dialogue;
  if (!d) return null;
  const dlg = getDialogue(d.dlg);
  const node = dlg.nodes[d.node] ?? dlg.nodes.start;
  const text = typeof node.text === 'function' ? node.text() : node.text;
  let opts = node.opts.filter((o) => !o.req || o.req());
  const entry = dlg.entry ? dlg.entry() : 'start';
  if (d.trader && d.node === entry && !opts.some((o) => o.next === '@trade')) opts = [{ text: 'Посмотреть товары.', next: '@trade' }, ...opts];
  if (opts.length === 0) opts = [{ text: 'Закончить разговор.', next: '@end' }];

  const go = (n: string) => {
    const cur = useGame.getState().ui.dialogue!;
    if (n === '@end') { g.closeUi(); return; }
    if (n === '@trade') { g.setUi({ dialogue: null, trade: { npcId: cur.npcId, name: cur.name, kind: cur.trader ?? 'general' } }); return; }
    if (n === '@craft') { g.setUi({ dialogue: null, craft: true }); return; }
    const nn = dlg.nodes[n]; if (!nn) { g.closeUi(); return; }
    nn.enter?.();
    useGame.getState().setUi({ dialogue: { ...useGame.getState().ui.dialogue!, node: n } });
  };
  const choose = (o: DOpt) => {
    if (o.check) {
      const r = g.check(o.check.skill, o.check.diff);
      const sk = SKILLS.find((s) => s.key === o.check!.skill)!.name;
      g.notify(`[${sk} ${o.check.diff}] ${r === 'full' ? 'полный успех' : r === 'partial' ? 'частичный успех' : 'неудача'}`, r === 'fail' ? 'bad' : 'good');
      if (r === 'full') o.check.fullEffect?.(); if (r === 'fail') o.check.failEffect?.();
      go(r === 'full' ? o.check.full : r === 'partial' ? o.check.partial ?? o.check.fail : o.check.fail);
    } else { o.effect?.(); go(o.next ?? 'start'); }
  };
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-end justify-center bg-gradient-to-t from-black/85 via-black/20 to-transparent p-3">
      <div className="scan relative w-full max-w-4xl border border-[#2a3630] bg-[#0b0e0d]/95">
        <div className="flex items-center gap-3 border-b border-[#2a3630] bg-[#101412] px-3 py-2">
          <div className="flex h-10 w-10 items-center justify-center border border-[#e3a23c]/60 bg-[#e3a23c]/10 text-lg text-[#f0b858]">{d.name[0]}</div>
          <div><div className="text-[#e8dcc4]">{d.name}</div><div className="text-[10px] uppercase tracking-widest text-[#7d8a82]">{d.role}</div></div>
          <button onClick={() => g.closeUi()} className="ml-auto text-[#7d8a82] hover:text-white">✕ Esc</button>
        </div>
        <div className="min-h-[90px] px-4 py-3 text-[15px] leading-7 text-[#dfe6e1]">{text}</div>
        <div className="flex flex-col gap-1 border-t border-[#1d2420] p-2">
          {opts.map((o, i) => (
            <button key={i} onClick={() => choose(o)} className="flex items-center gap-2 border border-transparent px-3 py-1.5 text-left text-sm text-[#b8c4bc] transition-colors hover:border-[#e3a23c]/60 hover:bg-[#e3a23c]/10 hover:text-[#f0d8a8]">
              <span className="text-[#e3a23c]">{i + 1}.</span><span className="flex-1">{o.text}</span>
              {o.check && <Tag color={g.skill(o.check.skill) >= o.check.diff ? '#5fd9a0' : '#d8452f'}>{SKILLS.find((s) => s.key === o.check!.skill)!.name} {o.check.diff}{g.hasPerk('analyst') ? ` · ${Math.round(g.chance(o.check.skill, o.check.diff) * 100)}%` : ''}</Tag>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------- ТОРГОВЛЯ ----------------
function TradeView() {
  const g = useGame(); const t = g.ui.trade;
  if (!t) return null;
  const stock = STOCK[t.kind].filter((id) => !(id === 'relay_unit' && g.flags.relaySold));
  const sellable = g.inventory.filter((s) => ITEMS[s.id] && s.id !== 'keycard' && ITEMS[s.id].value > 0 && g.equipped.weapon !== s.id && g.equipped.armor !== s.id);
  const buy = (id: string, n: number) => { const p = g.price(id, true) * n; if (!g.removeItem('credits', p)) { g.notify('Недостаточно кредитов', 'bad'); return; } g.addItem(id, n); if (id === 'relay_unit') g.setFlag('relaySold', true); g.notify(`Куплено: ${ITEMS[id].name}${n > 1 ? ' ×' + n : ''}`, 'good'); };
  const sell = (id: string, n: number) => { if (!g.removeItem(id, n)) return; g.addItem('credits', g.price(id, false) * n); g.notify(`Продано: ${ITEMS[id].name}${n > 1 ? ' ×' + n : ''}`); };
  const power = (g.flags.power ?? 'dark') as string;
  // «Стоки» — услуги торговца (те же деньги, что и товары, но не лут)
  const mult = g.serviceMult();
  const sleepP = sleepCost(mult);
  const radP = radScrubCost(mult);
  const wornForTrader = [...new Set(g.inventory.map((s) => s.id).filter((id) => ITEMS[id]?.weapon || ITEMS[id]?.armor))].filter((id) => (g.durability[id] ?? 100) < 100).slice(0, 3);
  return (
    <Modal title={`Торговля — ${t.name}`} onClose={() => g.closeUi()} wide>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs"><Tag color="#5fd9a0">Ваши кредиты: {g.credits}</Tag><Tag color="#9fb0a6">Торговля {g.skill('barter')} · Харизма {g.character.special.CHA}</Tag>{power === 'dark' && <Tag color="#d8452f">Дефицит энергии: цены выше</Tag>}{(power === 'restored' || power === 'shared') && <Tag color="#5fd9a0">Энергия вернулась: цены ниже</Tag>}{g.flags.complexCut && <Tag color="#d8452f">Нехватка электроники</Tag>}</div>
      <div className="grid gap-3 md:grid-cols-2">
        <div><div className="mb-1 text-[10px] uppercase tracking-widest text-[#e3a23c]">Товары</div>
          <div className="max-h-[48vh] space-y-1 overflow-y-auto">{stock.map((id) => (
            <div key={id} className="flex items-center justify-between border border-[#1d2420] bg-[#101412] px-2 py-1 text-sm"><div><div className="text-[#e8dcc4]">{ITEMS[id].name}</div><div className="text-[10px] text-[#7d8a82]">{ITEMS[id].desc.slice(0, 60)}</div></div><div className="flex items-center gap-1"><span className="text-[#e3a23c]">{g.price(id, true)}</span><Btn onClick={() => buy(id, 1)}>×1</Btn>{ITEMS[id].stack && <Btn onClick={() => buy(id, 5)}>×5</Btn>}</div></div>
          ))}</div></div>
        <div><div className="mb-1 text-[10px] uppercase tracking-widest text-[#e3a23c]">Ваши вещи</div>
          <div className="max-h-[48vh] space-y-1 overflow-y-auto">{sellable.map((s) => (
            <div key={s.id} className="flex items-center justify-between border border-[#1d2420] bg-[#101412] px-2 py-1 text-sm"><div className="text-[#e8dcc4]">{ITEMS[s.id].name} <span className="text-[#7d8a82]">×{s.qty}</span></div><div className="flex items-center gap-1"><span className="text-[#5fd9a0]">{g.price(s.id, false)}</span><Btn onClick={() => sell(s.id, 1)}>×1</Btn>{s.qty > 1 && <Btn onClick={() => sell(s.id, s.qty)}>все</Btn>}</div></div>
          ))}{sellable.length === 0 && <div className="py-4 text-center text-sm text-[#7d8a82]">Нечего продавать</div>}</div></div>
      </div>
      <div className="mt-3 border-t border-[#2a3630] pt-2">
        <div className="mb-1 text-[10px] uppercase tracking-widest text-[#e3a23c]">Услуги — куда девать кредиты</div>
        <div className="grid gap-1.5 md:grid-cols-3">
          <div className="border border-[#1d2420] bg-[#101412] p-2"><div className="text-xs text-[#e8dcc4]">Ночёвка — 8 ч + здоровье</div><div className="text-[10px] text-[#7d8a82]">Комната над лавкой, охрана включена</div><Btn variant="amber" className="mt-1 w-full" onClick={() => g.paySleep()}>Спать — {sleepP} кр.</Btn></div>
          <div className="border border-[#1d2420] bg-[#101412] p-2"><div className="text-xs text-[#e8dcc4]">Дезактивация — снять всю радиацию</div><div className="text-[10px] text-[#7d8a82]">У медика, без антирада. Сейчас {Math.round(g.rad)} рад</div><Btn variant="amber" className="mt-1 w-full" disabled={g.rad <= 0} onClick={() => g.scrubRad()}>{g.rad > 0 ? `Очистить — ${radP} кр.` : 'Чисто'}</Btn></div>
          <div className="border border-[#1d2420] bg-[#101412] p-2"><div className="text-xs text-[#e8dcc4]">Ремонт у торговца — за кредиты</div><div className="text-[10px] text-[#7d8a82]">Альтернатива верстаку (металлолом)</div>{wornForTrader.length === 0 ? <div className="mt-1 text-[11px] text-[#7d8a82]">Нечего чинить</div> : wornForTrader.map((id) => { const c = repairCreditCost(g.durability[id] ?? 100, mult); return <Btn key={id} variant="amber" className="mt-1 w-full text-xs" onClick={() => g.traderRepair(id)}>{ITEMS[id].name.slice(0, 14)} — {c} кр.</Btn>; })}</div>
        </div>
        <div className="mt-2 border border-[#1d2420] bg-[#0d100e] p-2">
          <div className="mb-1 text-[10px] uppercase tracking-widest text-[#e3a23c]">Обучение навыку — за кредиты (дороже с рангом, Торговля/Харизма снижают цену)</div>
          <div className="grid gap-1 md:grid-cols-3">{(['smallArms', 'medicine', 'repair', 'speech', 'survival', 'electronics'] as const).map((k) => { const cur = g.character.invested[k] || 0; const c = trainCost(cur, mult); const nm = SKILLS.find((s) => s.key === k)!.name; return <Btn key={k} variant="amber" className="text-xs" onClick={() => g.trainSkill(k)}>{nm} (+1) — {c} кр.</Btn>; })}<Btn variant="ghost" className="text-xs" onClick={() => g.setUi({ trade: null, panel: 'skills' as any })}>Все навыки — в окне персонажа</Btn></div>
        </div>
      </div>
    </Modal>
  );
}

// ---------------- ТЕРМИНАЛ ----------------
function TerminalView() {
  const g = useGame(); const t = g.ui.terminal;
  const content = t ? getTerminal(t.content) : null;
  const [sel, setSel] = useState<string | null>(null);
  const [out, setOut] = useState(''); const [busy, setBusy] = useState(false); const [lockUntil, setLockUntil] = useState(0); const [tick, setTick] = useState(0);
  useEffect(() => { setSel(null); setOut(''); }, [t?.id]);
  if (!t || !content) return null;
  const lock = content.lock; const locked = lock && !g.flags[lock.flag];
  const locking = Date.now() < lockUntil;
  const hack = () => {
    setBusy(true); setOut('ВЗЛОМ: подбор ключей…');
    setTimeout(() => {
      const r = g.check('hacking', lock!.diff);
      setBusy(false);
      if (r === 'fail') { engine.damagePlayer(4, 'shock'); setLockUntil(Date.now() + 6000); setOut('ДОСТУП ЗАПРЕЩЁН. Обратный импульс: -4 здоровья. Блокировка на 6 с.'); setTick((x) => x + 1); setTimeout(() => setTick((x) => x + 1), 6100); return; }
      g.setFlag(lock!.flag, true); g.giveXp(40, 'взлом терминала');
      if (r === 'partial') { engine.alarm(); setOut('ДОСТУП ПОЛУЧЕН. Зафиксирована аномалия: тревога!'); } else setOut('ДОСТУП ПОЛУЧЕН.');
    }, 1400);
  };
  const entry = content.entries.find((e) => e.id === sel);
  void tick;
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/75 p-3">
      <div className="scan relative flex h-[78vh] w-full max-w-4xl flex-col border-2 border-[#1f5c44] bg-[#030a07] font-mono text-[#5fd9a0] term-glow">
        <div className="flex items-center justify-between border-b border-[#1f5c44] px-3 py-1.5 text-xs tracking-widest"><span>■ {content.title}</span><button onClick={() => g.closeUi()}>[ВЫХОД · Esc]</button></div>
        <div className="flex min-h-0 flex-1">
          {locked ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="text-xl tracking-[0.3em]">ДОСТУП ОГРАНИЧЕН</div>
              <div className="text-xs text-[#3a9a78]">Требуется авторизация оператора</div>
              {lock!.keycard && g.count('keycard') > 0 && <button className="border border-[#5fd9a0] px-4 py-1.5 hover:bg-[#5fd9a0]/15" onClick={() => { g.setFlag(lock!.flag, true); setOut('Ключ-карта принята.'); }}>Приложить ключ-карту «Ω-3»</button>}
              <button disabled={busy || locking} onClick={hack} className="border border-[#5fd9a0] px-4 py-1.5 hover:bg-[#5fd9a0]/15 disabled:opacity-40">Взломать [Взлом систем {lock!.diff}{g.hasPerk('analyst') ? ` · ${Math.round(g.chance('hacking', lock!.diff) * 100)}%` : ''}]</button>
              {busy && <div className="h-1.5 w-56 bg-[#0b2a1f]"><div className="h-full animate-[grow_1.4s_linear] bg-[#5fd9a0]" style={{ width: '100%' }} /></div>}
              <div className="min-h-[20px] text-xs">{out}</div>
            </div>
          ) : (
            <>
              <div className="w-64 shrink-0 overflow-y-auto border-r border-[#1f5c44] p-2 text-sm">
                <div className="mb-1 text-[10px] uppercase tracking-widest text-[#3a9a78]">Файлы</div>
                {content.entries.map((e) => <button key={e.id} onClick={() => { setSel(e.id); setOut(''); if (e.codex) g.addCodex(e.codex); }} className={cn('block w-full px-2 py-1 text-left hover:bg-[#5fd9a0]/10', sel === e.id && 'bg-[#5fd9a0]/15')}>▸ {e.title}</button>)}
                {content.actions && content.actions.length > 0 && <div className="mb-1 mt-3 text-[10px] uppercase tracking-widest text-[#3a9a78]">Управление</div>}
                {content.actions?.map((a) => { const why = a.req?.() ?? null; return <button key={a.id} disabled={!!why} title={why ?? ''} onClick={() => { setSel(null); setOut(a.run()); g.addCodex('bureau'); setTick((x) => x + 1); }} className="block w-full px-2 py-1 text-left hover:bg-[#e3a23c]/10 disabled:opacity-35"><span className="text-[#e3a23c]">▶ {a.label}</span>{why && <div className="text-[10px] text-[#d8452f]">{why}</div>}</button>; })}
              </div>
              <div className="min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap p-4 text-[15px] leading-7">
                {entry ? (typeof entry.text === 'function' ? entry.text() : entry.text) : out || 'Выберите файл или команду.'}
                {entry && out && <div className="mt-4 text-[#e3a23c]">{out}</div>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- ЗАМОК ДВЕРИ ----------------
function LockView() {
  const g = useGame(); const l = g.ui.lock;
  const [msg, setMsg] = useState('');
  if (!l) return null;
  const methods = engine.lockMethods(l.doorId);
  return (
    <Modal title={l.name} onClose={() => g.closeUi()}>
      <p className="mb-3 text-sm text-[#b8c4bc]">Тяжёлый шлюз заперт. Рядом снаружи есть терминал управления; есть также другие способы — например, физика.</p>
      <div className="flex flex-col gap-2">
        {methods.map((m) => <Btn key={m.id} disabled={!m.ok} onClick={() => { const r = engine.useLock(l.doorId, m.id); if (r) setMsg(r); }} className="text-left">{m.label}{m.chance !== undefined && g.hasPerk('analyst') && <span className="text-[#5fd9a0]"> · {Math.round(m.chance * 100)}%</span>}{!m.ok && ' — нет ключ-карты'}</Btn>)}
        {msg && <div className="text-sm text-[#e3a23c]">{msg}</div>}
      </div>
    </Modal>
  );
}

// ---------------- ЛУТ ----------------
function LootView() {
  const g = useGame(); const l = g.ui.loot;
  const [, force] = useState(0);
  if (!l) return null;
  const st = ctx.ws.containers[l.id];
  if (!st) return null;
  const take = (i: number) => { const it = st.items[i]; if (!it) return; g.addItem(it.id, it.qty); st.items.splice(i, 1); force((x) => x + 1); engine.audio.ui('tick'); };
  const all = () => { for (const it of st.items) g.addItem(it.id, it.qty); st.items.length = 0; force((x) => x + 1); };
  return (
    <Modal title={l.name} onClose={() => g.closeUi()}>
      <div className="space-y-1">{st.items.map((it, i) => (
        <div key={i} className="flex items-center justify-between border border-[#1d2420] bg-[#101412] px-2 py-1 text-sm"><span className="text-[#e8dcc4]">{it.id === 'credits' ? 'Кредиты' : ITEMS[it.id]?.name ?? it.id} <span className="text-[#7d8a82]">×{it.qty}</span></span><Btn onClick={() => take(i)}>Взять</Btn></div>
      ))}{st.items.length === 0 && <div className="py-4 text-center text-sm text-[#7d8a82]">Пусто</div>}</div>
      {st.items.length > 0 && <Btn variant="amber" className="mt-3 w-full" onClick={all}>Взять всё</Btn>}
    </Modal>
  );
}

// ---------------- ВЕРСТАК ----------------
function CraftView() {
  const g = useGame();
  if (!g.ui.craft) return null;
  const worn = [...new Set(g.inventory.map((s) => s.id).filter((id) => WEAPON_IDS.includes(id)))]
    .filter((id) => (g.durability[id] ?? 100) < 100)
    .sort((a, b) => (g.durability[a] ?? 100) - (g.durability[b] ?? 100));
  return (
    <Modal title="Верстак: крафт и ремонт" onClose={() => g.closeUi()} wide>
      <div className="mb-2 border border-[#2a332c] bg-[#0d100e] p-2">
        <div className="mb-1 flex items-center justify-between"><span className="text-xs uppercase tracking-[0.2em] text-[#e8dcc4]">Ремонт оружия</span><span className="text-[10px] text-[#7d8a82]">металлолом ×{g.count('scrap_metal')}</span></div>
        {worn.length === 0 && <div className="text-[11px] text-[#7d8a82]">Всё оружие в отличном состоянии. Износ копится за выстрелы и попадания ближкой.</div>}
        <div className="grid gap-1.5 md:grid-cols-2">
          {worn.map((id) => {
            const d = g.durability[id] ?? 100, cost = repairCost(d), band = wearBand(d);
            const col = band === 'worn' ? '#e3a23c' : band === 'broken' ? '#ff2a1a' : '#d8452f';
            return (
              <div key={id} className="flex items-center justify-between gap-2 border border-[#1d2420] bg-[#101412] p-2">
                <div className="min-w-0">
                  <div className="truncate text-sm text-[#e8dcc4]">{ITEMS[id].name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px]" style={{ color: col }}>
                    <div className="h-1 w-14 overflow-hidden bg-black/70"><div className="h-full" style={{ width: `${d}%`, background: col }} /></div>
                    {band === 'broken' ? 'СЛОМАНО' : `${Math.round(d)}%`}
                  </div>
                </div>
                <Btn variant="amber" disabled={g.count('scrap_metal') < cost} onClick={() => g.repairWeapon(id)}>Починить ×{cost}</Btn>
              </div>
            );
          })}
        </div>
      </div>
      <div className="grid gap-1.5 md:grid-cols-2">
        {RECIPES.map((r) => {
          const has = Object.entries(r.needs).every(([id, n]) => g.count(id) >= n);
          const sk = r.skill ? g.skill(r.skill[0]) >= r.skill[1] : true;
          return (
            <div key={r.id} className="border border-[#1d2420] bg-[#101412] p-2 text-sm">
              <div className="flex items-center justify-between"><span className="text-[#e8dcc4]">{r.name}</span><Btn variant="amber" disabled={!has || !sk} onClick={() => {
                for (const [id, n] of Object.entries(r.needs)) g.removeItem(id, n);
                for (const [id, n] of Object.entries(r.gives)) g.addItem(id, id.startsWith('ammo') && g.hasPerk('engineer') ? n * 2 : n);
                g.notify(`Изготовлено: ${r.name}`, 'good'); g.giveXp(8, 'крафт');
              }}>Создать</Btn></div>
              <div className="mt-1 text-[11px] text-[#9fb0a6]">{Object.entries(r.needs).map(([id, n]) => <span key={id} className={g.count(id) >= n ? '' : 'text-[#d8452f]'}>{ITEMS[id].name} {g.count(id)}/{n} · </span>)}</div>
              {r.skill && <div className={cn('text-[10px]', sk ? 'text-[#5fd9a0]' : 'text-[#d8452f]')}>{SKILLS.find((s) => s.key === r.skill![0])!.name} {r.skill[1]}</div>}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-[#7d8a82]">Рецепты зависят от навыков. Перк «Инженер» удваивает выход боеприпасов.</p>
    </Modal>
  );
}

/** Сколько прожил персонаж — в дорогих играх это часть прощания, а не цифра в статистике. */
const runTime = (s: number) => `${Math.floor(s / 3600)} ч ${String(Math.floor(s / 60) % 60).padStart(2, '0')} мин`;
const runDate = (t: number) => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function DeathView() {
  const g = useGame();
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  useEffect(() => {
    if (g.ui.dead) listSaves().then((all) => setSaves(all.sort((a, b) => b.ts - a.ts).slice(0, 3)));
  }, [g.ui.dead]);
  if (!g.ui.dead) return null;
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/85">
      <div className="text-5xl font-black tracking-[0.3em] text-[#d8452f]">ВЫ ПОГИБЛИ</div>
      <div className="text-sm text-[#7d8a82]">Мир продолжит жить без вас. Он, в сущности, всегда так делал.</div>
      <div className="text-xs text-[#9fb0a6]">{g.character.name} · уровень {g.character.level} · в пути {runTime(engine.playTime)}</div>
      <SubmitRun outcome="death" />
      <div className="flex flex-col items-stretch gap-1.5">
        {saves.map((s) => (
          <button key={s.slot} onClick={() => engine.startLoad(s.slot)}
            className="flex min-w-[320px] items-center justify-between gap-4 border border-[#2a332c] bg-[#101412] px-3 py-2 text-left text-sm transition-colors hover:border-[#e3a23c]">
            <span>
              <span className="text-[#e8dcc4]">{s.slot === 'auto' ? 'Автосохранение' : s.name || s.slot}</span>
              {s.level != null && <span className="ml-2 text-[11px] text-[#7d8a82]">ур. {s.level}</span>}
            </span>
            <span className="text-[11px] text-[#7d8a82]">{runDate(s.ts)}</span>
          </button>
        ))}
        {saves.length === 0 && <div className="text-xs text-[#7d8a82]">Сохранений нет — путь придётся начать заново.</div>}
      </div>
      <div className="flex gap-2"><Btn variant="amber" onClick={() => engine.startLoad('auto')}>Загрузить автосохранение</Btn><Btn onClick={() => { engine.stop(); g.closeUi(); g.setPhase('menu'); }}>В главное меню</Btn></div>
    </div>
  );
}

export function Overlays() {
  return (<><Menus /><DialogueView /><TradeView /><TerminalView /><LockView /><LootView /><CraftView /><DeathView /></>);
}
