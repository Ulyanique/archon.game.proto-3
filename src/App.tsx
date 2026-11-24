import { useEffect, useRef } from 'react';
import { useGame } from '@/game/store';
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
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) engine.mount(ref.current); }, []);
  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black text-[#cdd6d0]">
      <div ref={ref} className="absolute inset-0" />
      {phase === 'menu' && <MainMenu />}
      {phase === 'create' && <CharacterCreation />}
      {phase === 'loading' && <Loading />}
      {phase === 'playing' && (<><HUD /><Overlays /></>)}
    </div>
  );
}
