/** **An answer kept for a short while** (`ttlMs`), by a key: it is used again instead of asking again, and is gone after its time or when the cache is cleared. */
export class TtlCache<V> {
  private readonly kept = new Map<string, { at: number; value: V }>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** the answer kept for this key, when it is not older than the time; none otherwise */
  get(key: string): V | undefined {
    const found = this.kept.get(key);
    if (!found) return undefined;
    if (this.now() - found.at > this.ttlMs) {
      this.kept.delete(key);
      return undefined;
    }
    return found.value;
  }

  set(key: string, value: V): void {
    this.kept.set(key, { at: this.now(), value });
  }

  /** forgets everything: what is kept may not be true any more */
  clear(): void {
    this.kept.clear();
  }
}
