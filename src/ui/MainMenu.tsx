import { useEffect, useState } from 'react';
import { useGame, DEFAULT_BINDINGS, BIND_LABELS } from '@/game/store';
import { engine } from '@/game/engine';
import { listSaves, deleteSave, type SaveMeta } from '@/game/save';
import { Btn, Panel } from './kit';
import { SettingsPanel } from './Panels';

function compat() {
  try {
    const c = document.createElement('canvas');
    return { webgl2: !!c.getContext('webgl2'), idb: !!window.indexedDB, audio: !!(window.AudioContext || (window as any).webkitAudioContext), webgpu: !!(navigator as any).gpu };
  } catch { return { webgl2: false, idb: false, audio: false, webgpu: false }; }
}

export function MainMenu() {
  const [view, setView] = useState<'main' | 'load' | 'settings' | 'controls' | 'about'>('main');
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const setPhase = useGame((s) => s.setPhase);
  const c = compat();
  useEffect(() => { listSaves().then(setSaves); }, [view]);

  return (
    <div className="scan absolute inset-0 overflow-hidden bg-[#070908]">
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,#0b100e 0%,#1b1710 62%,#3a2a14 100%)' }} />
      <svg className="absolute bottom-0 left-0 w-full" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice">
        <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0d0f0e" /><stop offset="1" stopColor="#2b2012" /></linearGradient></defs>
        <rect x="120" y="60" width="46" height="360" fill="url(#g1)" /><rect x="102" y="120" width="82" height="14" fill="#0b0c0b" />
        <polygon points="300,420 330,150 360,150 390,420" fill="#101211" /><rect x="326" y="120" width="38" height="40" fill="#0b0c0b" />
        <rect x="520" y="200" width="30" height="220" fill="#0c0d0d" /><rect x="640" y="140" width="30" height="280" fill="#0c0d0d" /><rect x="500" y="130" width="190" height="26" fill="#0a0b0b" />
        {Array.from({ length: 14 }).map((_, i) => <rect key={i} x={540 + i * 10} y={132} width="3" height="6" fill="#e3a23c" opacity={0.5 + (i % 3) * 0.2} />)}
        <rect x="860" y="30" width="60" height="390" fill="#0e100f" /><rect x="940" y="90" width="40" height="330" fill="#0b0d0c" /><rect x="1040" y="170" width="70" height="250" fill="#0d0f0e" />
        <path d="M0 380 Q200 340 400 370 T800 360 T1200 375 V420 H0Z" fill="#050606" />
        {Array.from({ length: 9 }).map((_, i) => <rect key={i} x={868} y={60 + i * 38} width="44" height="4" fill="#e3a23c" opacity={0.15 + (i % 4) * 0.12} />)}
      </svg>
      <div className="absolute inset-0 vignette" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-4">
        <div className="mb-1 text-[11px] uppercase tracking-[0.6em] text-[#7d8a82]">Постцивилизационная RPG</div>
        <h1 className="text-[clamp(56px,11vw,128px)] font-black leading-none tracking-[0.2em] text-[#e8dcc4]" style={{ textShadow: '0 0 30px rgba(227,162,60,0.35)' }}>ARCHON</h1>
        <div className="mb-8 mt-2 text-xs tracking-[0.35em] text-[#e3a23c]">БЕСКОНЕЧНЫЙ МИР · ЧЕСТНАЯ ФИЗИКА</div>

        {view === 'main' && (
          <div className="flex w-72 flex-col gap-2">
            <Btn variant="amber" className="py-2.5 text-base" onClick={() => setPhase('create')} disabled={!c.webgl2}>Новая игра</Btn>
            <Btn className="py-2.5" onClick={() => setView('load')} disabled={!c.webgl2}>Продолжить</Btn>
            <Btn className="py-2.5" onClick={() => setView('settings')}>Настройки</Btn>
            <Btn className="py-2.5" onClick={() => setView('controls')}>Управление</Btn>
            <Btn className="py-2.5" onClick={() => setView('about')}>О проекте</Btn>
            <div className="mt-4 text-center text-[10px] leading-5 text-[#7d8a82]">
              Рендер: {c.webgl2 ? 'WebGL2 ✓' : 'WebGL2 ✗ (браузер не поддерживается)'} · {c.webgpu ? 'WebGPU обнаружен' : 'WebGPU нет'}<br />
              Звук: {c.audio ? '✓' : '✗'} · Сохранения (IndexedDB): {c.idb ? '✓' : '✗'} · Режим: полностью офлайн
            </div>
          </div>
        )}
        {view === 'load' && (
          <Panel title="Загрузка" className="w-[520px] max-w-full" right={<button onClick={() => setView('main')} className="text-[#7d8a82] hover:text-white">✕</button>}>
            {saves.length === 0 && <div className="py-6 text-center text-sm text-[#7d8a82]">Сохранений пока нет.</div>}
            <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
              {saves.map((s) => (
                <div key={s.slot} className="flex items-center justify-between border border-[#2a3630] bg-[#151a17] p-2 text-sm">
                  <div><div className="text-[#e8dcc4]">{s.slot === 'auto' ? 'Автосохранение' : 'Слот ' + s.slot.replace('slot', '')} — {s.name} (ур. {s.level})</div><div className="text-[11px] text-[#7d8a82]">{new Date(s.ts).toLocaleString()} · {s.area} · {s.playMin} мин.</div></div>
                  <div className="flex gap-1"><Btn variant="amber" onClick={() => engine.startLoad(s.slot)}>Загрузить</Btn><Btn variant="danger" onClick={async () => { await deleteSave(s.slot); setSaves(await listSaves()); }}>✕</Btn></div>
                </div>
              ))}
            </div>
          </Panel>
        )}
        {view === 'settings' && <div className="w-[620px] max-w-full"><SettingsPanel onClose={() => setView('main')} /></div>}
        {view === 'controls' && (
          <Panel title="Управление" className="w-[560px] max-w-full" right={<button onClick={() => setView('main')} className="text-[#7d8a82] hover:text-white">✕</button>}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
              {Object.keys(DEFAULT_BINDINGS).map((k) => <div key={k} className="flex justify-between border-b border-[#1d2420] py-0.5"><span className="text-[#9fb0a6]">{BIND_LABELS[k]}</span><span className="text-[#e3a23c]">{DEFAULT_BINDINGS[k].replace('Key', '').replace('Left', '')}</span></div>)}
              <div className="flex justify-between border-b border-[#1d2420] py-0.5"><span className="text-[#9fb0a6]">Стрельба / бросок</span><span className="text-[#e3a23c]">ЛКМ</span></div>
              <div className="flex justify-between border-b border-[#1d2420] py-0.5"><span className="text-[#9fb0a6]">Прицеливание</span><span className="text-[#e3a23c]">ПКМ</span></div>
              <div className="flex justify-between border-b border-[#1d2420] py-0.5"><span className="text-[#9fb0a6]">Быстрые слоты</span><span className="text-[#e3a23c]">1–8</span></div>
              <div className="flex justify-between border-b border-[#1d2420] py-0.5"><span className="text-[#9fb0a6]">Приседание (запасная)</span><span className="text-[#e3a23c]">X</span></div>
              <div className="flex justify-between border-b border-[#1d2420] py-0.5"><span className="text-[#9fb0a6]">Геймпад</span><span className="text-[#e3a23c]">поддерживается</span></div>
            </div>
            <p className="mt-3 text-[11px] text-[#7d8a82]">Все клавиши переназначаются в Настройках. G — схватить физический объект (вес ограничен Силой), ЛКМ — бросить.</p>
          </Panel>
        )}
        {view === 'about' && (
          <Panel title="О проекте" className="w-[620px] max-w-full" right={<button onClick={() => setView('main')} className="text-[#7d8a82] hover:text-white">✕</button>}>
            <div className="space-y-2 text-sm leading-6 text-[#b8c4bc]">
              <p>ARCHON — научно-фантастическая RPG от первого лица. Мир бесконечен: рельеф, поселения, руины, комплексы и мегаструктуры на горизонте генерируются детерминированно из координат и подгружаются чанками вокруг игрока.</p>
              <p>Физика — Rapier3D с фиксированным шагом 60 Гц: масса, трение, импульсы, баллистика пуль с гравитацией и сопротивлением воздуха, взрывы, падение, переносимые и разрушаемые объекты.</p>
              <p>Стартовый регион: посёлок Тихий Шлюз, подстанция Ω-3, развалины склада и скрытое хранилище «Эхо». Квест «Тёмная сеть» решается пятью принципиально разными путями.</p>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
