// Минимальная шина событий между UI, данными и движком (EventBus).
type Fn = (payload?: any) => void;
const map = new Map<string, Set<Fn>>();

export const bus = {
  on(ev: string, fn: Fn) {
    if (!map.has(ev)) map.set(ev, new Set());
    map.get(ev)!.add(fn);
    return () => map.get(ev)?.delete(fn);
  },
  emit(ev: string, payload?: any) {
    map.get(ev)?.forEach((f) => f(payload));
  },
};
