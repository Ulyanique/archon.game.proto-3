/**
 * Отдача и «дыхание» камеры. Чистая математика, без THREE — чтобы поведение
 * проверялось тестами, а не глазами на одном мониторе.
 *
 * Почему не «просто подбросить pitch»: линейный подброс с равномерным возвратом
 * ощущается как резиновый шар. В дорогих шутерах отдача — это три слоя:
 *   1. резкий подброс в момент выстрела (быстрый, почти мгновенный);
 *   2. возврат с перелётом (камера чуть не доходит до исходной точки);
 *   3. забывание: если игрок не корректирует, прицел остаётся сдвинутым —
 *      иначе стрельба очередью превращается в лазер.
 */

/** Состояние отдачи камеры. */
export interface RecoilState {
  /** накопленный подброс по вертикали, радианы */
  pitch: number;
  /** накопленный увод по горизонтали, радианы */
  yaw: number;
  /** текущая скорость возврата, доля за секунду */
  recover: number;
}

export function newRecoil(): RecoilState {
  return { pitch: 0, yaw: 0, recover: 0 };
}

/**
 * Добавить отдачу от одного выстрела.
 *
 * @param st      состояние
 * @param recoil  параметр оружия (0.02 у пистолета, 0.12 у винтовки)
 * @param aim     прицеливание гасит отдачу
 * @param rnd     источник случайности (для тестов передаётся фиксированный)
 */
export function addRecoil(st: RecoilState, recoil: number, aim: boolean, rnd: () => number = Math.random): void {
  if (!(recoil > 0)) return;
  const mul = aim ? 0.62 : 1;
  // подброс растёт нелинейно: первые выстрелы очереди предсказуемы,
  // дальше ствол уводит всё сильнее — так очередь требует контроля
  const climb = 1 + Math.min(1.2, st.pitch * 14);
  st.pitch += recoil * 0.0062 * mul * climb;
  st.yaw += (rnd() - 0.5) * recoil * 0.0042 * mul;
  st.recover = 0;
}

/**
 * Шаг возврата. Возврат идёт только когда оружие не стреляет,
 * и никогда не возвращает больше, чем накоплено (иначе камера «прыгает» ниже цели).
 *
 * @param sinceShot  секунд с последнего выстрела
 */
export function stepRecoil(st: RecoilState, dt: number, sinceShot: number): void {
  if (!(dt > 0)) return;
  if (sinceShot < 0.14) return; // во время очереди камеру не тянет назад
  // мягкий вход: возврат нарастает за ~0.2 с, а не стартует рывком
  st.recover = Math.min(1, st.recover + dt * 5.5);
  const k = 1 - Math.exp(-dt * 7.5 * st.recover);
  const nextP = st.pitch * (1 - k);
  const nextY = st.yaw * (1 - k);
  // забывание: 12% отдачи остаётся навсегда, пока игрок сам не поправит прицел
  st.pitch = nextP < 1e-4 ? st.pitch * 0.88 : nextP;
  st.yaw = nextY < 1e-4 ? st.yaw * 0.88 : nextY;
}

/** Сброс отдачи (смена оружия, перезарядка, вход в тактику). */
export function clearRecoil(st: RecoilState): void {
  st.pitch = 0;
  st.yaw = 0;
  st.recover = 0;
}

/**
 * «Дыхание» при прицеливании: медленное покачивание прицела.
 * Амплитуда падает с выносливостью? Нет — наоборот: уставший стрелок дышит чаще,
 * поэтому амплитуда зависит от пульса, который мы отдаём снаружи.
 *
 * @param t      время, секунды
 * @param load   усталость 0..1 (0 — спокоен, 1 — выдохся)
 * @param aimT   степень прицеливания 0..1 (в hip-fire покачивания нет)
 * @return сдвиг в радианах: { pitch, yaw }
 */
export function breathSway(t: number, load: number, aimT: number): { pitch: number; yaw: number } {
  const a = Math.max(0, Math.min(1, aimT));
  const l = Math.max(0, Math.min(1, load));
  if (a <= 0) return { pitch: 0, yaw: 0 };
  // два несинхронных периода: дыхание (~3.4 с) и дрожь (~0.7 с)
  const breath = Math.sin(t * 1.85) * 0.0016;
  const tremor = Math.sin(t * 9.1) * 0.0006 * (0.35 + l);
  const amp = a * (0.5 + l * 1.4);
  return {
    pitch: (breath + tremor) * amp,
    yaw: Math.cos(t * 1.27) * 0.0012 * amp,
  };
}
