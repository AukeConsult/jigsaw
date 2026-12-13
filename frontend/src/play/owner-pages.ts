import { Injectable, inject, signal } from '@angular/core';
import { FeedService, isPicture } from '../app/jigsaw/feed.service';
import { PlaysService } from '../app/jigsaw/plays.service';

/** What the pages of an account have on them (`/play/<alias>/…`): the menu and the links of a banner leave out a page with nothing on it. */
export interface OwnerHas {
  readonly pictures: boolean;
  readonly packages: boolean;
  readonly games: boolean;
  /** others have played on its pictures: a game or a challenge with somebody else in it */
  readonly others: boolean;
}

export const OWNER_HAS_NOTHING: OwnerHas = { pictures: false, packages: false, games: false, others: false };

/** Whether there is anything to show a banner for: its own pictures or packages, or others playing on them. Its own games alone are not enough. */
export const hasBanner = (has: OwnerHas): boolean => has.pictures || has.packages || has.others;

@Injectable({ providedIn: 'root' })
export class OwnerPages {
  private readonly feed = inject(FeedService);
  private readonly plays = inject(PlaysService);
  /** of the account whose page is open, for its menu */
  readonly has = signal<OwnerHas>(OWNER_HAS_NOTHING);

  /** Asks what an account has: its own pictures, its packages (two questions, since a package can be placed after many pictures) and the games on them; what cannot be read counts as nothing. */
  async of(account: string): Promise<OwnerHas> {
    const [pictures, packages, games] = await Promise.all([
      this.feed.home({ account, page: 1, limit: 1 }).then((answer) => answer.tiles.some((tile) => isPicture(tile.item)), () => false),
      this.feed.home({ account, kinds: ['package'], page: 1, limit: 1 }).then((answer) => answer.tiles.length > 0, () => false),
      this.plays.rounds('public', undefined, account).then(
        ({ games: found, next }) => ({ any: found.length > 0 || next !== undefined, others: next !== undefined || found.some((game) => game.play.userId !== account) }),
        () => ({ any: false, others: false }),
      ),
    ]);
    return { pictures, packages, games: games.any, others: games.others };
  }
}
