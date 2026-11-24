// Карма: полосы, имена, финальные «кодэ». Чистая логика — UI и контент её только дёргают.
// Полосы намеренно НЕ симметричны: нейтрал широкий (−15…+15), чтобы случайные мелочи не делали из человека «доброго».

export type KarmaBand = 'saint' | 'good' | 'neutral' | 'bad' | 'monster';
export const KARMA_SAINT = 50;
export const KARMA_GOOD = 15;
export const KARMA_BAD = -15;
export const KARMA_MONSTER = -50;

export function karmaBand(k: number): KarmaBand {
  if (k >= KARMA_SAINT) return 'saint';
  if (k >= KARMA_GOOD) return 'good';
  if (k > KARMA_BAD) return 'neutral';
  if (k > KARMA_MONSTER) return 'bad';
  return 'monster';
}

export const karmaName = (k: number): string => {
  const b = karmaBand(k);
  return b === 'saint' ? 'Святость' : b === 'good' ? 'Доброта' : b === 'neutral' ? 'Нейтралитет' : b === 'bad' ? 'Жестокость' : 'Монструозность';
};

/** Оттенок кармы в UI (мир: amber — нейтрал, зелёный/красный — крайности). */
export const karmaColor = (k: number): string => {
  const b = karmaBand(k);
  return b === 'saint' ? '#7de3b8' : b === 'good' ? '#5fd9a0' : b === 'neutral' ? '#e3a23c' : b === 'bad' ? '#d8702f' : '#d8452f';
};

/** Строка-подсказка на панели «Фракции»: как город про вас. */
export function karmaHint(k: number): string {
  const b = karmaBand(k);
  if (b === 'saint') return 'О вас уже рассказывают в Шлюзе — как о том, за кого свет держится.';
  if (b === 'good') return 'Люди при встрече на секунду расслабляются.';
  if (b === 'bad') return 'Двери закрываются чуть раньше. Здороваются тише.';
  if (b === 'monster') return 'О вашем имени говорят шёпотом. Иногда — не говорят совсем.';
  return 'Вас ещё не решили, кем считать. Это удобно — и честно.';
}

/**
 * Финальное «кодэ» — одна строка, которой игра благодарит игрока за сдачу тылов.
 * Пусто для нейтрала: не у всех строгая моральная бухгалтерия, и это нормально.
 */
export function karmaCoda(k: number): string {
  const b = karmaBand(k);
  if (b === 'saint') return '\n\nВ голове звенит тишина — та самая, которой не бывает после удачной сделки. Вы никому не должны. Даже себе.';
  if (b === 'good') return '\n\nГде-то в Шлюзе уже зажигается свет. Пусть ненадолго.';
  if (b === 'bad') return '\n\nВселенная вычла это из общей чаши. Она хорошо считает.';
  if (b === 'monster') return '\n\nДаже турели на миг замерли. Или это показалось.';
  return '';
}
