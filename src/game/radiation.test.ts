// Радиация: зоны, защита, дозы. Чистая логика — движок её только дёргает раз в секунду.
import { describe, it, expect } from 'vitest';
import {
  RAD_ZONES, RAD_SICK_AT, RAD_CRITICAL_AT,
  radRateAt, nearestZone, radBand, survivalFactor, techsuitFactor, exposurePerSecond, sicknessDamage,
} from './radiation';
import { useGame } from './store';

describe('зоны', () => {
  it('в эпицентре подстанции фон заметен, но ниже болезни за секунду', () => {
    const r = radRateAt(150, -170);
    expect(r).toBeGreaterThan(0.3);
    expect(r).toBeLessThan(1.0);
  });

  it('за пределами зон фон нулевой (включая ровно край)', () => {
    expect(radRateAt(0, -90)).toBe(0); // Тихий Шлюз — чисто
    expect(radRateAt(150, -170 + 30)).toBe(0); // граница подстанции
    expect(radRateAt(150, -170 + 1000)).toBe(0);
  });

  it('фон монотонно убывает к краю зоны', () => {
    const c = radRateAt(150, -170), m = radRateAt(150, -170 + 12), e = radRateAt(150, -170 + 24);
    expect(c).toBeGreaterThan(m);
    expect(m).toBeGreaterThan(e);
    expect(e).toBeGreaterThanOrEqual(0);
  });

  it('«Эхо» фонит сильнее подстанции', () => {
    expect(radRateAt(-130, 80)).toBeGreaterThan(radRateAt(150, -170));
  });

  it('обе рукописные зоны на месте и различимы', () => {
    expect(RAD_ZONES.map((z) => z.id).sort()).toEqual(['echo', 'omega3']);
  });

  it('nearestZone находит свою зону, в чистом поле — null', () => {
    expect(nearestZone(150, -170)?.id).toBe('omega3');
    expect(nearestZone(-130, 80)?.id).toBe('echo');
    expect(nearestZone(1000, 1000)).toBeNull();
  });
});

describe('защита', () => {
  it('технокостюм режет фон на 85 %', () => {
    expect(techsuitFactor(true)).toBeCloseTo(0.15, 6);
    expect(techsuitFactor(false)).toBe(1);
  });

  it('выживание: линейно от 100 % до 55 % фона, клампится', () => {
    expect(survivalFactor(0)).toBe(1);
    expect(survivalFactor(50)).toBeCloseTo(0.775, 6);
    expect(survivalFactor(100)).toBeCloseTo(0.55, 6);
    expect(survivalFactor(10000)).toBeCloseTo(0.55, 6);
    expect(survivalFactor(-10)).toBe(1);
  });

  it('экспозиция складывает зону и защиту', () => {
    const raw = radRateAt(150, -170);
    expect(exposurePerSecond(150, -170, {})).toBeCloseTo(raw, 6);
    expect(exposurePerSecond(150, -170, { hasTechsuit: true })).toBeCloseTo(raw * 0.15, 6);
    expect(exposurePerSecond(150, -170, { survival: 100 })).toBeCloseTo(raw * 0.55, 6);
    expect(exposurePerSecond(150, -170, { hasTechsuit: true, survival: 100 })).toBeCloseTo(raw * 0.15 * 0.55, 6);
  });
});

describe('дозы и болезнь', () => {
  it('полосы дозы по порогам', () => {
    expect(radBand(0)).toBe('clean');
    expect(radBand(19.9)).toBe('clean');
    expect(radBand(20)).toBe('warm');
    expect(radBand(RAD_SICK_AT - 0.1)).toBe('warm');
    expect(radBand(RAD_SICK_AT)).toBe('hot');
    expect(radBand(RAD_CRITICAL_AT - 0.1)).toBe('hot');
    expect(radBand(RAD_CRITICAL_AT)).toBe('critical');
    expect(radBand(100)).toBe('critical');
  });

  it('урон только при болезни, критический сильнее', () => {
    expect(sicknessDamage(0)).toBe(0);
    expect(sicknessDamage(RAD_SICK_AT - 1)).toBe(0);
    expect(sicknessDamage(RAD_SICK_AT)).toBeGreaterThan(0);
    expect(sicknessDamage(RAD_CRITICAL_AT)).toBeGreaterThan(sicknessDamage(RAD_SICK_AT));
  });

  it('addRad клампится в 0..100', () => {
    const g = useGame.getState();
    useGame.setState({ rad: 98 });
    g.addRad(5);
    expect(useGame.getState().rad).toBe(100);
    useGame.setState({ rad: 2 });
    g.addRad(-5);
    expect(useGame.getState().rad).toBe(0);
    useGame.setState({ rad: 40 });
  });

  it('антирад выводит дозу полностью', () => {
    useGame.setState({ rad: 73, inventory: [{ id: 'antirad', qty: 1 }] });
    useGame.getState().useItem('antirad');
    expect(useGame.getState().rad).toBe(0);
    expect(useGame.getState().count('antirad')).toBe(0);
  });
});
