// Work the AI does once for the same words: who asks while it is being done waits for the same answer, and after a failure it is not asked again for a while (the three translations: a jigsaw, a tile, a post).

const REST_MS = 10 * 60_000;

/** What a person is answered while it rests. */
export const TRY_LATER = "It could not be translated. Try again later.";

export class OnceWithRest<T> {
  private readonly running = new Map<string, Promise<T>>();
  private readonly until = new Map<string, number>();

  constructor(private readonly now: () => number) {}

  /** it failed a moment ago */
  resting(key: string): boolean {
    return (this.until.get(key) ?? 0) > this.now();
  }

  rest(key: string): void {
    this.until.set(key, this.now() + REST_MS);
  }

  /** the answer of `make` for this key: the one that is on its way, or a new one */
  run(key: string, make: () => Promise<T>): Promise<T> {
    let job = this.running.get(key);
    if (!job) {
      job = make().finally(() => this.running.delete(key));
      this.running.set(key, job);
    }
    return job;
  }
}
