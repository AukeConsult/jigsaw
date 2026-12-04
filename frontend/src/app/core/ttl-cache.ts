/** **An answer kept for a short while** (`ttlMs`), by a key: it is used again instead of asking again, and is gone after its time or when the cache is cleared. */
export class TtlCache<V> {
  private readonly kept = new Map<string, { at: number; value: V }>();
  /** counts the times the cache was cleared: an answer that was asked for before a clear is not kept after it (`set`) */
  private cleared = 0;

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

  /** how many times the cache was cleared so far: said before asking, and given to `set` with the answer */
  generation(): number {
    return this.cleared;
  }

  /** keeps an answer; **not when the cache was cleared since `asked` (its generation when the question was sent): the answer may be from before what made it clear, and would bring back what is gone** */
  set(key: string, value: V, asked: number = this.cleared): void {
    if (asked === this.cleared) this.kept.set(key, { at: this.now(), value });
  }

  /** forgets everything: what is kept may not be true any more */
  clear(): void {
    this.cleared++;
    this.kept.clear();
  }
}
