// Фасад совместимости: фабрики моделей находятся в models/.
export { makeVanWreck } from './models/van-wreck';
export { makeTruckWreck } from './models/truck-wreck';
export { makeCarWreck } from './models/car-wreck';
export { makeMailbox } from './models/mailbox';
export { makeSatDish } from './models/sat-dish';

import { makeVanWreck } from './models/van-wreck';
import { makeTruckWreck } from './models/truck-wreck';
import { makeCarWreck } from './models/car-wreck';
export type WreckKind = 'van' | 'truck' | 'car';
export function makeWreck(kind: WreckKind) {
  if (kind === 'van') return makeVanWreck();
  if (kind === 'truck') return makeTruckWreck();
  return makeCarWreck();
}
