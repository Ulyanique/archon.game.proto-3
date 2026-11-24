import { useState } from 'react';
import { ARCHETYPES, BACKGROUNDS, SKILLS, SPECIAL_INFO, SPECIAL_KEYS, type SkillKey, type SpecialKey } from '@/game/data';
import { useGame, type Character } from '@/game/store';
import { engine } from '@/game/engine';
import { Btn, Panel, Tag } from './kit';
import { cn } from '@/utils/cn';

const POOL = 40;
/** пресет архетипа + 5 бонусных очков в профильные характеристики */
function preset(a: (typeof ARCHETYPES)[number]): Record<SpecialKey, number> {
  const sp = { ...a.special };
  if (a.id === 'custom') return sp;
  const order = [...SPECIAL_KEYS].sort((x, y) => sp[y] - sp[x]);
  let left = 5, i = 0;
  while (left > 0 && i < 40) { const k = order[i % 3]; if (sp[k] < 10) { sp[k]++; left--; } i++; }
  return sp;
}

export function CharacterCreation() {
  const setPhase = useGame((s) => s.setPhase);
  const [name, setName] = useState('Странник');
  const [gender, setGender] = useState<'м' | 'ж'>('м');
  const [arch, setArch] = useState('engineer');
  const [bg, setBg] = useState('drifter');
  const [special, setSpecial] = useState<Record<SpecialKey, number>>(preset(ARCHETYPES[0]));
  const [tags, setTags] = useState<SkillKey[]>([...ARCHETYPES[0].tags]);
  const [sel, setSel] = useState<SpecialKey>('INT');
  const used = SPECIAL_KEYS.reduce((a, k) => a + special[k], 0);
  const left = POOL - used;

  const pickArch = (id: string) => {
    const a = ARCHETYPES.find((x) => x.id === id)!;
    setArch(id); setSpecial(preset(a)); setTags([...a.tags]);
  };
  const adj = (k: SpecialKey, d: number) => {
    const v = special[k] + d;
    if (v < 1 || v > 10 || (d > 0 && left <= 0)) return;
    setSpecial({ ...special, [k]: v }); setSel(k);
  };
  const toggleTag = (k: SkillKey) => setTags(tags.includes(k) ? tags.filter((t) => t !== k) : tags.length < 3 ? [...tags, k] : tags);
  const valid = name.trim().length > 0 && left === 0 && tags.length === 3;

  const start = () => {
    const c: Character = { name: name.trim(), gender, archetype: arch, background: bg, special, tags, invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [] };
    engine.startNew(c);
  };
  const hp = 80 + special.END * 10 + 5, carry = 40 + special.STR * 10;

  return (
    <div className="scan absolute inset-0 overflow-y-auto bg-[#080a09] p-4 md:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-4 flex items-end justify-between">
          <div><div className="text-[10px] uppercase tracking-[0.5em] text-[#7d8a82]">Протокол идентификации</div><h2 className="text-3xl font-black tracking-[0.25em] text-[#e8dcc4]">СОЗДАНИЕ ПЕРСОНАЖА</h2></div>
          <Btn variant="ghost" onClick={() => setPhase('menu')}>← Назад</Btn>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4">
            <Panel title="Личность">
              <label className="text-[11px] uppercase tracking-widest text-[#7d8a82]">Имя</label>
              <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} className="mb-3 mt-1 w-full border border-[#2a3630] bg-black/50 px-2 py-1.5 text-[#e8dcc4] outline-none focus:border-[#e3a23c]" />
              <div className="flex gap-2">{(['м', 'ж'] as const).map((g) => <Btn key={g} variant={gender === g ? 'amber' : 'default'} onClick={() => setGender(g)}>{g === 'м' ? 'Мужчина' : 'Женщина'}</Btn>)}</div>
            </Panel>
            <Panel title="Архетип">
              <div className="grid grid-cols-1 gap-1.5">
                {ARCHETYPES.map((a) => (
                  <button key={a.id} onClick={() => pickArch(a.id)} className={cn('border p-2 text-left transition-colors', arch === a.id ? 'border-[#e3a23c] bg-[#e3a23c]/10' : 'border-[#2a3630] bg-[#151a17] hover:border-[#5a6a60]')}>
                    <div className="text-sm text-[#e8dcc4]">{a.name}</div><div className="text-[11px] text-[#7d8a82]">{a.desc}</div>
                  </button>
                ))}
              </div>
            </Panel>
          </div>
          <div className="space-y-4">
            <Panel title="Предыстория">
              <div className="flex flex-col gap-1.5">
                {BACKGROUNDS.map((b) => (
                  <button key={b.id} onClick={() => setBg(b.id)} className={cn('border p-2 text-left transition-colors', bg === b.id ? 'border-[#5fd9a0] bg-[#5fd9a0]/10' : 'border-[#2a3630] bg-[#151a17] hover:border-[#5a6a60]')}>
                    <div className="text-sm text-[#e8dcc4]">{b.name}</div><div className="text-[11px] leading-4 text-[#7d8a82]">{b.desc}</div>
                  </button>
                ))}
              </div>
            </Panel>
            <Panel title="Навыки-фавориты (+20)" right={<span>{tags.length}/3</span>}>
              <div className="flex flex-wrap gap-1.5">
                {SKILLS.map((s) => <button key={s.key} onClick={() => toggleTag(s.key)} className={cn('border px-2 py-1 text-[11px]', tags.includes(s.key) ? 'border-[#e3a23c] bg-[#e3a23c]/15 text-[#f0b858]' : 'border-[#2a3630] text-[#9fb0a6] hover:border-[#5a6a60]')}>{s.name}</button>)}
              </div>
            </Panel>
          </div>
          <div className="space-y-4">
            <Panel title="Характеристики S.P.E.C.I.A.L." right={<span className={left === 0 ? 'text-[#5fd9a0]' : 'text-[#e3a23c]'}>очков: {left}</span>}>
              <div className="space-y-1">
                {SPECIAL_KEYS.map((k) => (
                  <div key={k} onClick={() => setSel(k)} className={cn('flex items-center justify-between border px-2 py-1', sel === k ? 'border-[#e3a23c]/60 bg-[#e3a23c]/5' : 'border-transparent')}>
                    <div className="w-32 text-sm text-[#cdd6d0]"><span className="text-[#e3a23c]">{k}</span> {SPECIAL_INFO[k].name}</div>
                    <div className="flex items-center gap-2"><Btn className="px-2 py-0" onClick={() => adj(k, -1)}>−</Btn><span className="w-6 text-center text-lg text-[#e8dcc4]">{special[k]}</span><Btn className="px-2 py-0" onClick={() => adj(k, 1)}>+</Btn></div>
                  </div>
                ))}
              </div>
              <p className="mt-2 min-h-[48px] text-[11px] leading-4 text-[#7d8a82]">{SPECIAL_INFO[sel].desc}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[#2a3630] pt-2"><Tag color="#5fd9a0">Здоровье {hp}</Tag><Tag color="#5fd9a0">Груз {carry} кг</Tag><Tag color="#5fd9a0">ОД {8 + Math.floor(special.AGI / 2)}</Tag><Tag color="#5fd9a0">Крит {Math.round(3 + special.LCK * 1.2)}%</Tag></div>
            </Panel>
            <Btn variant="amber" className="w-full py-3 text-base tracking-[0.3em]" disabled={!valid} onClick={start}>НАЧАТЬ ИГРУ</Btn>
            {!valid && <div className="text-center text-[11px] text-[#d8452f]">{left !== 0 ? `Распределите все очки (осталось: ${left})` : tags.length !== 3 ? 'Выберите 3 навыка-фаворита' : 'Введите имя'}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
