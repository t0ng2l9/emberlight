type Listener<T> = (payload: T) => void;

export class EventBus<Events extends { [K in keyof Events]: Events[K] }> {
  private listeners = new Map<keyof Events, Set<Listener<never>>>();

  on<K extends keyof Events>(event: K, fn: Listener<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<never>);
    return () => {
      this.off(event, fn);
    };
  }

  off<K extends keyof Events>(event: K, fn: Listener<Events[K]>): void {
    const set = this.listeners.get(event);
    if (!set) {
      return;
    }
    set.delete(fn as Listener<never>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) {
      return;
    }
    // Snapshot so unsubscribing during emit does not disturb remaining listeners
    const snapshot = Array.from(set) as Array<Listener<Events[K]>>;
    for (const fn of snapshot) {
      fn(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
