import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGame, useHud, type HitKind } from '@/game/store';
import { ITEMS } from '@/game/data';
import { questTitle } from '@/game/content';
import { areasNear } from '@/game/terrain';
import { Bar } from './kit';
import { cn } from '@/utils/cn';
import { engine } from '@/game/engine';
import { radBand } from '@/game/radiation';
import { wearBand } from '@/game/durability';
import { mats } from '@/game/gfx';

const fmtTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const bearing = (dx: number, dz: number) => ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;

function Compass() {
  const yaw = useHud((s) => s.yaw), px = useHud((s) => s.px), pz = useHud((s) => s.pz), markers = useHud((s) => s.markers), enemies = useHud((s) => s.enemies);
  const heading = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
  const pos = (b: number) => { let d = ((b - heading + 540) % 360) - 180; return d; };
  const ticks: { b: number; l: string }[] = [];
  for (let b = 0; b < 360; b += 15) ticks.push({ b, l: b % 90 === 0 ? ['С', 'В', 'Ю', 'З'][b / 90] : '' });
  const x = (d: number) => `${50 + (d / 130) * 100}%`;
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 h-8 w-[420px] max-w-[50vw] -translate-x-1/2 overflow-hidden border-y border-[#2a3630] bg-black/40 text-[11px]">
      {ticks.map((t) => { const d = pos(t.b); if (Math.abs(d) > 62) return null; return <div key={t.b} className="absolute top-0 -translate-x-1/2 text-center" style={{ left: x(d) }}><div className={cn('mx-auto w-px bg-[#7d8a82]', t.l ? 'h-3' : 'h-1.5')} />{t.l && <div className={cn(t.b % 90 === 0 ? 'text-[#e3a23c]' : 'text-[#7d8a82]')}>{t.l}</div>}</div>; })}
      {markers.map((m, i) => { const d = pos(bearing(m.x - px, m.z - pz)); if (Math.abs(d) > 62) return null; return <div key={i} className="absolute top-0 -translate-x-1/2 text-[#e3a23c]" style={{ left: x(d) }}>◆</div>; })}
      {enemies.map((m, i) => { const d = pos(bearing(m.x - px, m.z - pz)); if (Math.abs(d) > 62) return null; return <div key={'e' + i} className="absolute bottom-0 -translate-x-1/2 text-[#d8452f]" style={{ left: x(d) }}>▲</div>; })}
      <div className="absolute left-1/2 top-0 h-full w-px bg-[#e3a23c]/70" />
    </div>
  );
}

function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const hud = useHud();
  const discovered = useGame((s) => s.discovered);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const g = c.getContext('2d')!; const S = c.width, R = S / 2, sc = 0.7;
    g.clearRect(0, 0, S, S);
    g.save(); g.beginPath(); g.arc(R, R, R - 2, 0, 7); g.clip();
    g.fillStyle = 'rgba(8,12,10,0.8)'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#1d2a24'; g.lineWidth = 1;
    for (let r = 25; r < 140; r += 25) { g.beginPath(); g.arc(R, R, r * sc, 0, 7); g.stroke(); }
    const cs = Math.cos(hud.yaw), sn = Math.sin(hud.yaw);
    const toS = (x: number, z: number) => { const dx = x - hud.px, dz = z - hud.pz; return [R + (dx * cs - dz * sn) * sc, R + (dx * sn + dz * cs) * sc]; };
    for (const a of areasNear(hud.px, hud.pz, 1)) {
      if (!discovered.includes(a.id)) continue;
      const [x, y] = toS(a.x, a.z);
      g.fillStyle = a.kind === 'settlement' ? '#5fd9a0' : '#9a8a60'; g.fillRect(x - 4, y - 4, 8, 8);
    }
    for (const m of hud.markers) { const [x, y] = toS(m.x, m.z); g.fillStyle = '#e3a23c'; g.save(); g.translate(x, y); g.rotate(0.785); g.fillRect(-4, -4, 8, 8); g.restore(); }
    for (const c of (hud.covers ?? [])) { const [x, y] = toS(c.x, c.z); g.strokeStyle = '#6ab0ff'; g.lineWidth = 2; g.strokeRect(x - 5, y - 5, 10, 10); }
    for (const e of hud.enemies) { const [x, y] = toS(e.x, e.z); g.fillStyle = '#d8452f'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    g.restore();
    g.fillStyle = '#e8dcc4'; g.beginPath(); g.moveTo(R, R - 7); g.lineTo(R + 5, R + 5); g.lineTo(R - 5, R + 5); g.closePath(); g.fill();
    g.strokeStyle = '#2a3630'; g.lineWidth = 2; g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.stroke();
  }, [hud.px, hud.pz, hud.yaw, hud.markers, hud.enemies, (hud as any).covers, discovered]);
  return <canvas ref={ref} width={150} height={150} className="rounded-full" />;
}


/**
 * Хитмаркер. Вид попадания читается мгновенно, без текста:
 * обычное — четыре коротких штриха, голова — крупнее и жёлтым,
 * убийство — крест и красный, броня — ромб (попадание прошло, но урона мало).
 */
function HitMark({ kind, big, critical }: { kind: HitKind; big: boolean; critical: boolean }) {
  const color = kind === 'kill' ? '#ff3b2f' : kind === 'head' ? '#ffcf4a' : kind === 'armor' ? '#9fb4c8' : '#e8e2d0';
  const size = big ? 34 : 22;
  const thick = big ? 3 : 2;
  const anim = kind === 'kill' ? 'hitmark-kill 0.45s ease-out forwards' : 'hitmark 0.32s ease-out forwards';
  if (kind === 'armor') {
    return (
      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ animation: anim }}>
        <div style={{ width: size * 0.6, height: size * 0.6, border: `${thick}px solid ${color}`, transform: 'rotate(45deg)', opacity: 0.9 }} />
      </div>
    );
  }
  const arm = (rot: number) => (
    <div
      key={rot}
      style={{
        position: 'absolute', left: '50%', top: '50%', width: thick, height: size * 0.34,
        background: color, borderRadius: 1,
        transform: `translate(-50%,-50%) rotate(${rot}deg) translateY(${-size * 0.3}px)`,
        boxShadow: critical ? `0 0 6px ${color}` : 'none',
      }}
    />
  );
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: size, height: size, animation: anim }}>
      {[45, 135, 225, 315].map(arm)}
      {kind === 'kill' && <div style={{ position: 'absolute', inset: -6, border: `1px solid ${color}`, borderRadius: '50%', opacity: 0.5 }} />}
    </div>
  );
}

export function HUD() {
  // Точечные подписки: движок пишет HUD 10 раз в секунду, и при подписке на весь стор
  // React перерисовывал бы всё дерево HUD на каждое обновление (включая миникарту).
  const hud = useHud(useShallow((x) => ({
    yaw: x.yaw, px: x.px, pz: x.pz, tactical: x.tactical, hurt: x.hurt, aim: x.aim, hitMark: x.hitMark, hitKind: x.hitKind, critical: x.critical,
    interact: x.interact, threat: x.threat, phase: x.phase, targets: x.targets, held: x.held,
    mag: x.mag, reserve: x.reserve, weapon: x.weapon, reloading: x.reloading, flash: x.flash,
    locked: x.locked, contextLost: x.contextLost, area: x.area, fps: x.fps, chunks: x.chunks, bodies: x.bodies,
    stamina: x.stamina, awareness: x.awareness, ap: x.ap, maxAp: x.maxAp, hurtDir: x.hurtDir, radRate: x.radRate,
    focus: x.focus, overwatch: x.overwatch, covers: x.covers, markers: x.markers, enemies: x.enemies,
  })));
  const g = useGame(useShallow((x) => ({
    hp: x.hp, hunger: x.hunger, thirst: x.thirst, time: x.time, credits: x.credits, rad: x.rad,
    equipped: x.equipped, hotbar: x.hotbar, notes: x.notes, settings: x.settings, ui: x.ui, character: x.character,
    maxHp: x.maxHp, count: x.count, hasPerk: x.hasPerk, quests: x.quests, durability: x.durability,
  })));
  const s = g.settings;
  const w = g.equipped.weapon ? ITEMS[g.equipped.weapon] : null;
  const maxHp = g.maxHp();
  const active = Object.entries(g.quests).filter(([, q]) => q.status === 'active');
  const [qid, q] = active[0] ?? [];
  const lowHp = g.hp < maxHp * 0.3;
  const uiOpen = !!(g.ui.panel || g.ui.dialogue || g.ui.terminal || g.ui.loot || g.ui.trade || g.ui.lock || g.ui.craft || g.ui.dead);

  return (
    <div className="pointer-events-none absolute inset-0 text-[#cdd6d0]">
      <div className="vignette absolute inset-0" />
      {hud.tactical && <div className="tact-tint absolute inset-0" />}
      {hud.hurt > 0 && <div className="hurt-vig absolute inset-0" style={{ opacity: hud.hurt }} />}
      {/* направление урона: дуга у края экрана, повёрнутая к источнику (0° — спереди) */}
      {hud.hurt > 0.15 && hud.hurtDir !== null && (
        <div
          className="absolute left-1/2 top-1/2 h-0 w-0"
          style={{ transform: `rotate(${hud.hurtDir}deg)` }}
        >
          <div
            className="absolute -translate-x-1/2 rounded-t-full border-t-2 border-x-2"
            style={{
              width: 190,
              height: 62,
              top: -Math.max(window.innerWidth, window.innerHeight) * 0.42,
              borderColor: `rgba(216,69,47,${Math.min(0.95, hud.hurt)})`,
              filter: 'blur(0.3px)',
            }}
          />
        </div>
      )}
      {lowHp && <div className="hurt-vig pulse2 absolute inset-0 opacity-40" />}

      {s.compass && <Compass />}

      {/* верх-лево: район, время, задание */}
      <div className="absolute left-4 top-3 max-w-[340px] text-xs">
        <div className="text-[#e3a23c]">{hud.area || 'Пустоши'}</div>
        <div className="text-[#7d8a82]">{fmtTime(g.time)} · {Math.round(g.hunger) > 70 ? 'голод ' : ''}{Math.round(g.thirst) > 70 ? 'жажда' : ''}</div>
        {q && qid && (
          <div className="mt-3 border-l-2 border-[#e3a23c] bg-black/40 px-2 py-1">
            <div className="text-[10px] uppercase tracking-widest text-[#e3a23c]">{questTitle(qid)}</div>
            <div className="text-[11px] leading-4 text-[#b8c4bc]">{q.notes[q.notes.length - 1]}</div>
          </div>
        )}
      </div>

      {/* верх-право: миникарта */}
      <div className="absolute right-4 top-3 flex flex-col items-end gap-1">
        {s.minimap && <Minimap />}
        <div className="text-[9px] text-[#46524a]">{hud.fps} FPS · X {Math.round(hud.px)} Z {Math.round(hud.pz)}{process.env.NODE_ENV === 'development' && ` · земля ${mats.terrain.normalMap ? 'старый материал' : 'v2'}`}</div>
      </div>

      {/* уведомления */}
      <div className="absolute right-4 top-[210px] flex w-[320px] flex-col items-end gap-1">
        {g.notes.map((n) => (
          <div key={n.id} className={cn('note-in border-l-2 bg-black/60 px-2 py-1 text-right text-xs', n.kind === 'good' ? 'border-[#5fd9a0] text-[#8fe8c0]' : n.kind === 'bad' ? 'border-[#d8452f] text-[#f09080]' : n.kind === 'xp' ? 'border-[#e3a23c] text-[#f0b858]' : 'border-[#7d8a82] text-[#cdd6d0]')}>{n.text}</div>
        ))}
      </div>

      {/* прицел */}
      {!uiOpen && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className={cn('rounded-full bg-white/80 transition-all', hud.aim ? 'h-1 w-1' : 'h-1.5 w-1.5')} />
          {!hud.aim && <div className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25" />}
          {hud.hitMark > 0 && <HitMark kind={hud.hitKind} big={hud.hitMark > 1} critical={hud.critical} />}
        </div>
      )}
      {/* индикатор скрытности: враг заметил вас настолько, насколько заполнен глаз */}
      {!uiOpen && hud.awareness > 0.04 && (
        <div className="absolute left-1/2 top-[61%] flex -translate-x-1/2 flex-col items-center gap-1">
          <div className={cn('h-1.5 w-24 border bg-black/70', hud.awareness > 0.85 ? 'border-[#d8452f]' : hud.awareness > 0.5 ? 'border-[#e3a23c]' : 'border-[#5a6a60]')}>
            <div
              className="h-full transition-[width] duration-150"
              style={{
                width: `${Math.min(100, hud.awareness * 100)}%`,
                background: hud.awareness > 0.85 ? '#d8452f' : hud.awareness > 0.5 ? '#e3a23c' : '#5fd9a0',
              }}
            />
          </div>
          <div className={cn('text-[9px] uppercase tracking-[0.25em]', hud.awareness > 0.85 ? 'text-[#d8452f] pulse2' : 'text-[#7d8a82]')}>
            {hud.awareness > 0.85 ? 'обнаружены' : hud.awareness > 0.5 ? 'подозревают' : 'замечен'}
          </div>
        </div>
      )}
      {hud.interact && !uiOpen && (
        <div className="absolute left-1/2 top-[56%] -translate-x-1/2 border border-[#e3a23c]/50 bg-black/65 px-3 py-1 text-sm text-[#f0b858]">{hud.interact}</div>
      )}
      {hud.threat >= 2 && !hud.tactical && !uiOpen && <div className="pulse2 absolute left-1/2 top-[18%] -translate-x-1/2 text-[11px] uppercase tracking-[0.3em] text-[#d8452f]">⚠ угроза · T — тактический режим</div>}
      {hud.tactical && <div className="absolute left-1/2 top-[14%] -translate-x-1/2 text-center">
        <div className="text-xs uppercase tracking-[0.4em] text-[#6ab0ff]">Тактический режим · {hud.phase === 'player' ? 'ваш ход' : 'ход противников'}</div>
        <div className="text-[10px] text-[#7d8a82]">время идёт пока вы двигаетесь · Enter — закончить ход{hud.phase === 'player' ? ' · Q прицел (1 ОД) · V овервотч (3 ОД)' : ''}</div>
        {hud.focus && <div className="mt-1 text-[10px] tracking-[0.2em] text-[#f0b858]">◎ Прицеливание — следующий выстрел точнее и сильнее</div>}
        {hud.overwatch && <div className="mt-1 text-[10px] tracking-[0.2em] text-[#ff6b6b]">◉ Овервотч — авто-огонь в ход врага</div>}
      </div>}
      {hud.tactical && hud.targets.map((t, i) => (
        <div key={i} className="absolute -translate-x-1/2 -translate-y-full text-center text-[10px]" style={{ left: `${t.x}%`, top: `${t.y}%` }}>
          <div className="text-[#f09080]">{t.name}</div>
          <div className="mx-auto h-1 w-14 bg-black/70"><div className="h-full bg-[#d8452f]" style={{ width: `${t.hp * 100}%` }} /></div>
          <div className="text-[#6ab0ff]">{t.chance}%</div>
        </div>
      ))}

      {/* низ-лево: состояние */}
      <div className="absolute bottom-4 left-4 w-60 space-y-1.5">
        {g.rad > 1 && (() => {
          const band = radBand(g.rad);
          const suit = g.equipped.armor === 'techsuit';
          const col = band === 'critical' ? '#ff2a1a' : band === 'hot' ? '#d8452f' : '#e3a23c';
          return (
            <div className={cn('flex items-center gap-2 border px-2 py-1 text-[9px] uppercase tracking-[0.18em]', band === 'critical' && 'pulse2')} style={{ borderColor: col + '77', background: 'rgba(0,0,0,0.6)', color: col }}>
              <span aria-hidden className="text-[11px] leading-none">☢</span>
              <span>{Math.round(g.rad)} рад</span>
              <div className="h-1.5 w-16 overflow-hidden bg-black/70"><div className="h-full" style={{ width: `${Math.min(100, g.rad)}%`, background: col }} /></div>
              {hud.radRate > 0.004 && <span className="pulse2">В зоне</span>}
              {suit && <span className="text-[#6ab0ff]">Костюм</span>}
            </div>
          );
        })()}
        <Bar value={g.hp} max={maxHp} color={lowHp ? '#d8452f' : '#5fd9a0'} label="Здоровье" h={10} />
        <Bar value={hud.stamina} max={100} color="#e3a23c" label="Выносливость" h={6} />
        {(g.hunger > 40 || g.thirst > 40) && <div className="flex gap-2 text-[10px]"><span className="text-[#e3a23c]">Голод {Math.round(g.hunger)}%</span><span className="text-[#6ab0ff]">Жажда {Math.round(g.thirst)}%</span></div>}
        {hud.held && <div className="text-[10px] text-[#e3a23c]">Удерживаете физический объект</div>}
      </div>

      {/* низ-центр: хотбар + ОД */}
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        {hud.tactical && <div className="flex items-center gap-1">{Array.from({ length: hud.maxAp }).map((_, i) => <div key={i} className={cn('h-2.5 w-4 border', i < Math.ceil(hud.ap) ? 'border-[#6ab0ff] bg-[#6ab0ff]/70' : 'border-[#2a3630]')} />)}<span className="ml-2 text-[11px] text-[#6ab0ff]">ОД {hud.ap.toFixed(1)}</span>{hud.focus && <span className="ml-2 text-[10px] text-[#f0b858]">Q·прицел</span>}{hud.overwatch && <span className="ml-2 text-[10px] text-[#ff6b6b]">V·овер</span>}</div>}
        <div className="flex gap-1">
          {g.hotbar.map((id, i) => {
            const d = id ? ITEMS[id] : null; const have = id ? g.count(id) : 0;
            return (
              <div key={i} className={cn('relative flex h-12 w-14 flex-col items-center justify-center border bg-black/55 text-[10px]', id && g.equipped.weapon === id ? 'border-[#e3a23c]' : 'border-[#2a3630]', id && have < 1 && 'opacity-30')}>
                <span className="absolute left-1 top-0 text-[9px] text-[#7d8a82]">{i + 1}</span>
                <span className="px-0.5 text-center leading-3 text-[#cdd6d0]">{d?.name.slice(0, 13)}</span>
                {d && have > 1 && <span className="absolute bottom-0 right-1 text-[#e3a23c]">{have}</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* низ-право: оружие */}
      <div className="absolute bottom-4 right-4 text-right">
        <div className="text-xs uppercase tracking-widest text-[#7d8a82]">{hud.weapon}</div>
        {w?.weapon?.kind === 'gun' && <div className="text-3xl text-[#e8dcc4]">{hud.mag}<span className="text-lg text-[#7d8a82]"> / {hud.reserve}</span></div>}
        {w?.weapon?.kind === 'thrown' && <div className="text-3xl text-[#e8dcc4]">{hud.reserve}</div>}
        {g.equipped.weapon && (() => {
          const d = g.durability[g.equipped.weapon!] ?? 100;
          if (d >= 100) return null;
          const band = wearBand(d);
          const col = band === 'worn' ? '#e3a23c' : '#d8452f';
          return (
            <div className="mt-1 flex items-center justify-end gap-2 text-[9px] uppercase tracking-[0.18em]" style={{ color: col }}>
              <span>{band === 'broken' ? 'Сломано' : `Прочность ${Math.round(d)}%`}</span>
              <div className="h-1 w-16 overflow-hidden bg-black/70"><div className={cn('h-full', band === 'broken' && 'pulse2')} style={{ width: `${d}%`, background: col }} /></div>
            </div>
          );
        })()}
        {hud.reloading && <div className="pulse2 text-[11px] text-[#e3a23c]">перезарядка…</div>}
        {hud.flash && <div className="text-[10px] text-[#e3a23c]">фонарь вкл.</div>}
      </div>

      {hud.contextLost && <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/80 text-[#e3a23c]">Потерян графический контекст. Восстановление…</div>}
      {!hud.locked && !uiOpen && <div className="pointer-events-auto absolute inset-0 flex cursor-pointer items-center justify-center bg-black/55" onMouseDown={() => engine.relock()}><div className="border border-[#e3a23c]/60 bg-black/70 px-6 py-3 text-sm tracking-[0.3em] text-[#f0b858]">КЛИКНИТЕ, ЧТОБЫ ПРОДОЛЖИТЬ</div></div>}
    </div>
  );
}
