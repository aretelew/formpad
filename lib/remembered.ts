/** A map that keeps only the `max` entries used last. */
export class RecentMap<T> {
  private readonly entries = new Map<string, T>();

  constructor(private readonly max: number) {}

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get(key: string): T | undefined {
    const value = this.entries.get(key);
    // Put back last, as the one used most recently.
    if (this.entries.delete(key)) this.entries.set(key, value!);
    return value;
  }

  set(key: string, value: T) {
    this.entries.delete(key);
    this.entries.set(key, value);
    if (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!);
  }

  clear() {
    this.entries.clear();
  }

  forEach(visit: (value: T, key: string) => void) {
    this.entries.forEach(visit);
  }
}

/** `compute`, keeping its recent results: the same key always has the same one. */
export function remembered<T>(compute: (key: string) => T, max = 2000): (key: string) => T {
  const kept = new RecentMap<T>(max);
  return (key) => {
    if (!kept.has(key)) kept.set(key, compute(key));
    return kept.get(key)!;
  };
}
