import { useEffect, useState } from 'react';
import { useGame, DEFAULT_BINDINGS, BIND_LABELS } from '@/game/store';
import { engine } from '@/game/engine';
import { listSaves, deleteSave, type SaveMeta } from '@/game/save';
import { Btn, Panel } from './kit';
import { SettingsPanel } from './Panels';
import { HallPanel, CloudSaves } from './Cloud';
import keyart from '@/assets/menu-keyart.jpg';

function compat() {
  try {
    const c = document.createElement('canvas');
    return { webgl2: !!c.getContext('webgl2'), idb: !!window.indexedDB, audio: !!(window.AudioContext || (window as any).webkitAudioContext), webgpu: !!(navigator as any).gpu };
  } catch { return { webgl2: false, idb: false, audio: false, webgpu: false }; }
}

/* Искры задаём заранее, а не через Math.random на рендере: экран обязан быть
   одинаковым на каждом открытии и не перезапускать анимацию при ререндере. */
const EMBERS = Array.from({ length: 14 }, (_, i) => ({
  left: (i * 137.5 + 11) % 96,
  size: 1.6 + (i * 7 % 3) * 0.8,
  dur: 8 + (i * 13 % 7),
  delay: -(i * 2.37),
  dx: ((i * 29) % 64) - 32,
  o: 0.35 + (i * 11 % 5) * 0.13,
}));

type View = 'main' | 'load' | 'settings' | 'controls' | 'about' | 'hall';

function MenuBtn({ num, label, primary, onClick, disabled, autoFocus }: {
  num: string; label: string; primary?: boolean; onClick: () => void; disabled?: boolean; autoFocus?: boolean;
}) {
  return (
    <button
      autoFocus={autoFocus}
      disabled={disabled}
      onClick={onClick}
      className={[
        'group flex w-full items-baseline gap-4 border px-4 py-[11px] text-left uppercase backdrop-blur-[2px]',
        'transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3a23c]',
        'disabled:cursor-not-allowed disabled:opacity-30',
        primary
          ? 'border-[#e3a23c]/70 bg-[#e3a23c]/12 text-[#f2c063] shadow-[0_0_28px_rgba(227,162,60,0.18),inset_0_0_18px_rgba(227,162,60,0.06)] hover:bg-[#e3a23c]/22'
          : 'border-[#3a453f]/70 bg-black/45 text-[#cdd6d0] hover:translate-x-1.5 hover:border-[#e3a23c]/70 hover:bg-[#e3a23c]/10 hover:text-[#f2c063]',
      ].join(' ')}
    >
      <span className={`text-[10px] tracking-[0.35em] transition-colors ${primary ? 'text-[#e3a23c]' : 'text-[#6d7a71] group-hover:text-[#e3a23c]'}`}>{num}</span>
      <span className="text-[13px] font-bold tracking-[0.3em]">{label}</span>
      <span aria-hidden className="ml-auto -translate-x-2 text-[#e3a23c] opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100">→</span>
    </button>
  );
}

const ok = (v: boolean) => (v ? '✓' : '✗');

export function MainMenu() {
  const [view, setView] = useState<View>('main');
  const [artSource, setArtSource] = useState<'primary' | 'fallback' | 'failed'>('primary');
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const setPhase = useGame((s) => s.setPhase);
  const c = compat();
  useEffect(() => { listSaves().then(setSaves); }, [view]);

  return (
    <div className="scan absolute inset-0 select-none overflow-hidden bg-[#05080a] text-[#cdd6d0]">
      {/* Ключ-арт: одна статичная картинка вместо градиента и рукописного SVG-силуэта. */}
      {artSource !== 'failed' && <img
        src={artSource === 'fallback' ? '/menu-keyart.jpg?v=2' : keyart.src}
        onError={() => setArtSource((current) => current === 'primary' ? 'fallback' : 'failed')}
        alt=""
        aria-hidden
        draggable={false}
        className="menu-art pointer-events-none absolute inset-0 h-full w-full object-cover object-[64%_42%]"
      />}
      {artSource === 'failed' && (
        <div role="status" className="absolute bottom-12 right-4 z-20 max-w-sm border border-amber-700 bg-black/90 p-3 text-xs text-amber-200">
          Фон меню не загрузился. Проверьте доступность изображений в превью и обновите страницу.
        </div>
      )}
      {/* Скримы: тень слева под текст, уход в черноту снизу и по краям. */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,rgba(4,7,6,0.94)_0%,rgba(4,7,6,0.78)_26%,rgba(4,7,6,0.25)_52%,rgba(4,7,6,0.05)_70%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,rgba(3,5,5,0.88)_0%,transparent_26%)]" />
      <div className="pointer-events-none absolute inset-0 vignette" />
      {/* Искры из-под колёс и телеграфных столбов. */}
      {EMBERS.map((e, i) => (
        <span
          key={i}
          aria-hidden
          className="ember pointer-events-none absolute bottom-0 rounded-full bg-[#e8b45a]"
          style={{ left: `${e.left}%`, width: e.size, height: e.size, ['--dx' as string]: `${e.dx}px`, ['--dur' as string]: `${e.dur}s`, ['--delay' as string]: `${e.delay}s`, ['--eo' as string]: e.o, boxShadow: '0 0 6px rgba(232,180,90,0.8)' }}
        />
      ))}
      {/* Угловые скобки — рамка бортового терминала. */}
      <div aria-hidden className="pointer-events-none absolute left-4 top-4 h-7 w-7 border-l-2 border-t-2 border-[#e3a23c]/35" />
      <div aria-hidden className="pointer-events-none absolute right-4 top-4 h-7 w-7 border-r-2 border-t-2 border-[#e3a23c]/35" />
      <div aria-hidden className="pointer-events-none absolute bottom-4 left-4 h-7 w-7 border-b-2 border-l-2 border-[#e3a23c]/35" />
      <div aria-hidden className="pointer-events-none absolute bottom-4 right-4 h-7 w-7 border-b-2 border-r-2 border-[#e3a23c]/35" />

      <div className="relative z-10 flex h-full flex-col overflow-y-auto px-[clamp(20px,5.5vw,88px)] py-5">
        {/* Верхняя строка статуса */}
        <header className="flex items-center justify-between text-[10px] uppercase tracking-[0.4em] text-[#93a197]">
          <span className="flex items-center gap-3">
            <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-[#e3a23c] shadow-[0_0_8px_rgba(227,162,60,0.9)]" />
            Постцивилизационная RPG
          </span>
          <span className="hidden sm:inline">Узел связи · Канал 7</span>
        </header>

        {/* Титул + меню */}
        <main className="flex min-h-0 flex-1 flex-col justify-center py-4">
          <h1
            className="menu-glow text-[clamp(64px,min(11vw,15vh),132px)] font-black leading-[0.95] tracking-[0.18em] text-[#ece1c8]"
          >ARCHON</h1>
          <div className="mt-3 flex items-center gap-3">
            <span aria-hidden className="h-px w-16 bg-gradient-to-r from-[#e3a23c] to-transparent" />
            <div className="text-[11px] font-semibold uppercase tracking-[0.32em] text-[#e3a23c]">Мир, который можно зачистить</div>
          </div>
          <div className="mt-1.5 text-[10px] uppercase tracking-[0.24em] text-[#7d8a82]">Процедурные поселения · пять концовок · честная физика</div>

          {view === 'main' && (
            <>
              <nav aria-label="Главное меню" className="mt-8 flex w-[min(330px,88vw)] flex-col gap-2">
                <MenuBtn num="01" label="Новая игра" primary autoFocus disabled={!c.webgl2} onClick={() => setPhase('create')} />
                <MenuBtn num="02" label="Продолжить" disabled={!c.webgl2} onClick={() => setView('load')} />
                <MenuBtn num="03" label="Настройки" onClick={() => setView('settings')} />
                <MenuBtn num="04" label="Управление" onClick={() => setView('controls')} />
                <MenuBtn num="05" label="Зал славы" onClick={() => setView('hall')} />
                <MenuBtn num="06" label="О проекте" onClick={() => setView('about')} />
              </nav>
              <div className="mt-5 text-[9px] uppercase tracking-[0.3em] text-[#5d6a61]">16 навыков · 12 перков · 2 фракции · 1 пустошь</div>
            </>
          )}

          {view === 'load' && (
            <Panel title="Загрузка" className="mt-6 w-[min(540px,94vw)] max-h-[46vh] overflow-y-auto" right={<button onClick={() => setView('main')} aria-label="Закрыть" className="text-[#7d8a82] hover:text-white">✕</button>}>
              {saves.length === 0 && <div className="py-6 text-center text-sm text-[#7d8a82]">Сохранений пока нет. Пустошь ждёт первого захода.</div>}
              <div className="flex flex-col gap-1.5">
                {saves.map((s) => (
                  <div key={s.slot} className="flex items-center justify-between gap-3 border border-[#2a3630] bg-[#151a17] p-2 text-sm">
                    <div><div className="text-[#e8dcc4]">{s.slot === 'auto' ? 'Автосохранение' : 'Слот ' + s.slot.replace('slot', '')} — {s.name} (ур. {s.level})</div><div className="text-[11px] text-[#7d8a82]">{new Date(s.ts).toLocaleString()} · {s.area} · {s.playMin} мин.</div></div>
                    <div className="flex shrink-0 gap-1"><Btn variant="amber" onClick={() => engine.startLoad(s.slot)}>Загрузить</Btn><Btn variant="danger" aria-label="Удалить сохранение" onClick={async () => { await deleteSave(s.slot); setSaves(await listSaves()); }}>✕</Btn></div>
                  </div>
                ))}
              </div>
              <CloudSaves />
            </Panel>
          )}
          {view === 'hall' && <HallPanel onClose={() => setView('main')} />}
          {view === 'settings' && <div className="mt-6 w-[min(640px,94vw)] max-h-[62vh] overflow-y-auto"><SettingsPanel onClose={() => setView('main')} /></div>}
          {view === 'controls' && (
            <Panel title="Управление" className="mt-6 w-[min(560px,94vw)] max-h-[52vh] overflow-y-auto" right={<button onClick={() => setView('main')} aria-label="Закрыть" className="text-[#7d8a82] hover:text-white">✕</button>}>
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
            <Panel title="О проекте" className="mt-6 w-[min(640px,94vw)] max-h-[56vh] overflow-y-auto" right={<button onClick={() => setView('main')} aria-label="Закрыть" className="text-[#7d8a82] hover:text-white">✕</button>}>
              <div className="space-y-2 text-sm leading-6 text-[#b8c4bc]">
                <p>ARCHON — научно-фантастическая RPG от первого лица в постапокалиптической пустоши. Мир детерминированно генерируется из координат: поселения пяти архетипов — шахты, блокпосты, фермы, радиостанции и мёртвые узлы — плюс руины и мегаструктуры-ориентиры на горизонте.</p>
                <p>Физика — Rapier3D с фиксированным шагом 60 Гц: масса, трение, импульсы, баллистика пуль с гравитацией и сопротивлением воздуха, взрывы, переносимые и разрушаемые объекты.</p>
                <p>Стартовый регион: посёлок Тихий Шлюз, подстанция Ω-3, развалины склада и скрытое хранилище «Эхо». Квест «Тёмная сеть» решается пятью принципиально разными путями, каждая развязка меняет мир.</p>
                <p>Полный офлайн: сохранения в браузере, переназначение клавиш, геймпад, доступность (тряска камеры, покачивание, reduced-motion).</p>
              </div>
            </Panel>
          )}
        </main>

        {/* Нижняя строка: честная диагностика вместо декора */}
        <footer className="flex items-end justify-between gap-4 border-t border-[#2a3630]/60 pt-3 text-[9px] uppercase leading-4 tracking-[0.18em] text-[#6d7a71]">
          <div className="max-w-[60%]">
            Рендер WebGL2 {ok(c.webgl2)} · WebGPU {ok(c.webgpu)} · Звук {ok(c.audio)} · Сохранения {ok(c.idb)}<br />
            Режим: полностью офлайн<span aria-hidden className="menu-caret text-[#e3a23c]">_</span>
          </div>
          <div className="hidden text-right sm:block">
            Rapier3D · шаг 60 Гц<br />Физика считает честно
          </div>
        </footer>
      </div>
    </div>
  );
}
