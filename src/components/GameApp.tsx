'use client';
import { useEffect, useRef } from 'react';
import { heightAt } from '@/game/terrain';
import { ITEMS } from '@/game/data';
import { useGame, useHud } from '@/game/store';
import { engine } from '@/game/engine';
import { MainMenu } from '@/ui/MainMenu';
import { CharacterCreation } from '@/ui/CharacterCreation';
import { HUD } from '@/ui/HUD';
import { Overlays } from '@/ui/Interact';

function Loading() {
  const text = useGame((s) => s.loadingText), pct = useGame((s) => s.loadingPct);
  return (
    <div className="scan absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#050706]">
      <div className="mb-6 text-4xl font-black tracking-[0.4em] text-[#e8dcc4]">ARCHON</div>
      <div className="h-1.5 w-80 border border-[#2a3630] bg-black"><div className="h-full bg-[#e3a23c] transition-[width] duration-200" style={{ width: `${pct * 100}%` }} /></div>
      <div className="mt-3 text-xs tracking-widest text-[#7d8a82]">{text}</div>
    </div>
  );
}

export default function App() {
  const phase = useGame((s) => s.phase);
  const photo = useHud((s) => s.photo);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) engine.mount(ref.current); }, []);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      (window as unknown as Record<string, unknown>).__archon = { engine, useGame, heightAt, ITEMS };
    }
    const onKey = (e: KeyboardEvent) => {
      if (useGame.getState().phase !== 'playing') return;
      if (e.code === 'F10') { e.preventDefault(); engine.photoMode(); }
      else if (e.code === 'F9') { e.preventDefault(); engine.screenshot(); }
      else if (e.code === 'Escape' && useHud.getState().photo) useHud.setState({ photo: false });
    };
    window.addEventListener('keydown', onKey);
    if ('serviceWorker' in navigator && location.protocol.startsWith('http') && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black text-[#cdd6d0]">
      <div ref={ref} className="absolute inset-0" />
      {phase === 'menu' && <MainMenu />}
      {phase === 'create' && <CharacterCreation />}
      {phase === 'loading' && <Loading />}
      {phase === 'playing' && (<>{!photo && <HUD />}<Overlays />{photo && <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 border border-[#2a3630] bg-black/55 px-3 py-1 text-[10px] uppercase tracking-[0.3em] text-[#7d8a82] opacity-60">Фоторежим · F9 — снимок · F10 — выход</div>}</>)}
    </div>
  );
}
