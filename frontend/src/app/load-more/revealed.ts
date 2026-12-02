import { computed, signal } from '@angular/core';

/**
 * **A list that the service gives whole, shown a part at a time** (the accounts, the AI use, the tiles one writes, the rounds of a picture): the same endless scroll as a list that is read a batch at a time
 * (`app-load-more` under it asks for the next part, `more`, as its end comes near), so every list in the app reads alike. `items` is the whole list; `shown` is the part of it to draw; `reset` begins again
 * from the first part (a new search or filter).
 */
export class Revealed<T> {
  static readonly STEP = 20;
  private readonly count = signal(Revealed.STEP);
  readonly shown = computed(() => this.items().slice(0, this.count()));
  readonly hasMore = computed(() => this.count() < this.items().length);

  constructor(private readonly items: () => readonly T[]) {}

  more(): void {
    this.count.update((n) => n + Revealed.STEP);
  }

  reset(): void {
    this.count.set(Revealed.STEP);
  }
}
