import { useCallback, useEffect, useState } from 'react';
import { Btn, Panel } from './kit';
import { engine } from '@/game/engine';
import { listSaves, type SaveMeta } from '@/game/save';
import { cloudDelete, cloudList, cloudPull, cloudPush, currentRunSummary, fetchHall, submitRun, type CloudMeta, type HallEntry } from '@/game/cloud';

const ARCH: Record<string, string> = { engineer: 'Инженер', scout: 'Разведчик', scientist: 'Учёный', soldier: 'Солдат', diplomat: 'Дипломат', medic: 'Медик', custom: 'Свой путь' };
const fmtMin = (m: number) => `${Math.floor(m / 60)} ч ${String(m % 60).padStart(2, '0')} м`;

/** Зал славы — топ забегов из PostgreSQL. */
export function HallPanel({ onClose, highlight }: { onClose?: () => void; highlight?: number }) {
  const [rows, setRows] = useState<HallEntry[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { fetchHall().then(setRows).catch(() => setErr(true)); }, []);
  return (
    <Panel title="Зал славы" className="mt-6 w-[min(680px,94vw)] max-h-[56vh] overflow-y-auto" right={onClose && <button onClick={onClose} aria-label="Закрыть" className="text-[#7d8a82] hover:text-white">✕</button>}>
      {err && <div className="py-6 text-center text-sm text-[#d8452f]">Не удалось связаться с архивом. Попробуйте позже.</div>}
      {!rows && !err && <div className="py-6 text-center text-sm text-[#7d8a82]">Расшифровка архива…</div>}
      {rows && rows.length === 0 && <div className="py-6 text-center text-sm text-[#7d8a82]">Зал пока пуст. Первая запись — за вами.</div>}
      {rows && rows.length > 0 && (
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase tracking-widest text-[#7d8a82]">
            <tr><th className="py-1">#</th><th>Позывной</th><th>Ур.</th><th>Убийств</th><th>Квестов</th><th>Время</th><th className="text-right">Счёт</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={`border-t border-[#1d2420] ${r.id === highlight ? 'bg-[#e3a23c]/15 text-[#f2c063]' : ''}`}>
                <td className="py-1.5 text-[#e3a23c]">{i + 1}</td>
                <td className="text-[#e8dcc4]">{r.callsign}<span className="ml-2 text-[10px] text-[#6d7a71]">{ARCH[r.archetype] ?? r.archetype}{r.outcome === 'retired' ? ' · ушёл' : ' · пал'}</span></td>
                <td>{r.level}</td><td>{r.kills}</td><td>{r.quests}</td><td>{fmtMin(r.playMin)}</td>
                <td className="text-right font-bold text-[#f2c063]">{r.score.toLocaleString('ru-RU')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

/** Облачные сохранения: список локальных слотов + список облачных. */
export function CloudSaves() {
  const [local, setLocal] = useState<SaveMeta[]>([]);
  const [cloud, setCloud] = useState<CloudMeta[] | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setLocal((await listSaves()).filter((s) => !s.slot.endsWith('.bak')));
    try { setCloud(await cloudList()); } catch { setCloud(null); setMsg('Облако недоступно'); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const wrap = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); setMsg(ok); } catch (e) { setMsg((e as Error).message); }
    setBusy(false); refresh();
  };
  return (
    <div className="mt-3 border-t border-[#2a3630] pt-3">
      <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-widest text-[#e3a23c]"><span>☁ Облако</span><span className="normal-case tracking-normal text-[#7d8a82]">{msg}</span></div>
      <div className="flex flex-col gap-1.5">
        {local.map((s) => (
          <div key={'l' + s.slot} className="flex items-center justify-between gap-2 border border-[#1d2420] bg-[#101412] px-2 py-1.5 text-xs">
            <span className="text-[#cdd6d0]">{s.slot === 'auto' ? 'Автосохранение' : 'Слот ' + s.slot.replace('slot', '')} · {s.name} · ур. {s.level}</span>
            <Btn disabled={busy} onClick={() => wrap(() => cloudPush(s.slot, { name: s.name, level: s.level, area: s.area, playMin: s.playMin }), 'Отправлено в облако')}>↑ В облако</Btn>
          </div>
        ))}
        {local.length === 0 && <div className="text-xs text-[#7d8a82]">Локальных сохранений нет.</div>}
      </div>
      {cloud && cloud.length > 0 && (
        <div className="mt-2 flex flex-col gap-1.5">
          {cloud.map((c) => (
            <div key={'c' + c.slot} className="flex items-center justify-between gap-2 border border-[#2a3630] bg-[#151a17] px-2 py-1.5 text-xs">
              <span><span className="text-[#5fd9a0]">☁</span> {c.slot === 'auto' ? 'Автосохранение' : 'Слот ' + c.slot.replace('slot', '')} · {c.name} · ур. {c.level} <span className="text-[#6d7a71]">{new Date(c.updatedAt).toLocaleString('ru-RU')}</span></span>
              <span className="flex shrink-0 gap-1">
                <Btn variant="amber" disabled={busy} onClick={() => wrap(async () => { await cloudPull(c.slot); await engine.startLoad(c.slot); }, 'Загружено')}>↓ Играть</Btn>
                <Btn variant="danger" disabled={busy} aria-label="Удалить из облака" onClick={() => wrap(() => cloudDelete(c.slot), 'Удалено из облака')}>✕</Btn>
              </span>
            </div>
          ))}
        </div>
      )}
      {cloud && cloud.length === 0 && <div className="mt-2 text-xs text-[#7d8a82]">В облаке пока ничего нет.</div>}
    </div>
  );
}

/** Кнопка «Записать забег» — смерть или добровольный уход. */
export function SubmitRun({ outcome, onDone }: { outcome: 'death' | 'retired'; onDone?: (e: HallEntry) => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'err'>('idle');
  const [entry, setEntry] = useState<HallEntry | null>(null);
  const sum = currentRunSummary(Math.round(engine.playTime / 60));
  const go = async () => {
    setState('busy');
    try { const e = await submitRun(Math.round(engine.playTime / 60), outcome); setEntry(e); setState('done'); onDone?.(e); } catch { setState('err'); }
  };
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="text-[11px] text-[#9fb0a6]">Счёт забега: <span className="font-bold text-[#f2c063]">{sum.score.toLocaleString('ru-RU')}</span> · убийств {sum.kills} · квестов {sum.quests}</div>
      {state === 'done' ? <div className="text-xs text-[#5fd9a0]">Записано в Зал славы (#{entry?.id}).</div>
        : <Btn variant="amber" disabled={state === 'busy'} onClick={go}>{state === 'busy' ? 'Запись…' : state === 'err' ? 'Ошибка — повторить' : 'Записать в Зал славы'}</Btn>}
    </div>
  );
}
