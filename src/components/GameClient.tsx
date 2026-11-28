"use client";

import dynamic from "next/dynamic";

const GameApp = dynamic(() => import("./GameApp"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-[#050706] text-xs tracking-[0.4em] text-[#7d8a82]">
      ARCHON · ЗАГРУЗКА ДВИЖКА
    </div>
  ),
});

export default function GameClient() {
  return <GameApp />;
}
