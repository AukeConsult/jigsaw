import { signal } from '@angular/core';

/**
 * **A list read a batch at a time** (My rounds, everybody's rounds, everybody's challenges): what is read so far, what to ask for the batch after it (`next`: nothing, there is no more), and whether a batch is being read or failed.
 * `app-load-more` under the list asks for the next batch (`read`) as its end comes near. `fetch` gets the `before` to ask with (nothing for the first batch).
 */
export class Batches<T> {
  readonly items = signal<T[]>([]);
  readonly next = signal<number | undefined>(undefined);
  readonly reading = signal(false);
  readonly failed = signal(false);
  /** a batch has been asked for (also when it failed or was empty): the list is not read for the first time any more */
  readonly started = signal(false);

  constructor(private readonly fetch: (before?: number) => Promise<{ items: T[]; next?: number }>) {}

  /** Reads the first batch, or the one after those that are shown (one at a time). */
  async read(): Promise<void> {
    if (this.reading()) return;
    this.started.set(true);
    this.reading.set(true);
    this.failed.set(false);
    try {
      const { items, next } = await this.fetch(this.next());
      this.items.update((now) => [...now, ...items]);
      this.next.set(next);
    } catch {
      this.failed.set(true);
    }
    this.reading.set(false);
  }
}
