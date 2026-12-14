import { Injectable, inject, signal } from '@angular/core';
import { FavoritesService } from './favorites.service';
import { FollowsService } from './follows.service';
import { homeCache } from './home-cache';
import { SolvedService } from './solved.service';

/**
 * **Refresh: what the pages show is read from the service again, without loading the app again** (under the counts of the filter's choices). What the home page kept is dropped and the hearts, the solved and the follows are read
 * anew; what else shows something read from the service (the list and its tiles, the band of the rounds that are going) watches `asked` and reads it again, keeping what it shows until the answer is there.
 */
@Injectable({ providedIn: 'root' })
export class ReadAgain {
  private readonly favorites = inject(FavoritesService);
  private readonly solved = inject(SolvedService);
  private readonly follows = inject(FollowsService);

  /** how many times it has been asked for: read in an effect by what reads again */
  readonly asked = signal(0);

  now(): void {
    homeCache.clear();
    this.favorites.refresh();
    this.solved.refresh();
    this.follows.refresh();
    this.asked.update((times) => times + 1);
  }
}
