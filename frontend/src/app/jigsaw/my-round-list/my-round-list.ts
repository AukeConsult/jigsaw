import { Component, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { Batches } from '../../load-more/batches';
import { LoadMore } from '../../load-more/load-more';
import { JigsawUserService } from '../jigsaw-user.service';
import { PlaysService, UserGame } from '../plays.service';
import { cardInfoPreference, viewShapePreference } from '../view-switch/view-switch';
import { RoundList } from '../round-list/round-list';

/**
 * **The list of the rounds the user has played** (`/play/mine/rounds`): it reads them a batch at a time, the older ones as the end of the list comes near (`app-load-more`, as the home page and everybody's rounds), and shows them with
 * `app-round-list` (rows or cards, Continue or Look, Delete, who sees each). Nothing played yet says so, with the way to begin.
 */
@Component({
  selector: 'app-my-round-list',
  imports: [RouterLink, TranslocoDirective, RoundList, LoadMore],
  providers: [provideTranslocoScope('jigsawUser')],
  templateUrl: './my-round-list.html',
})
export class MyRoundList {
  protected readonly users = inject(JigsawUserService);
  private readonly plays = inject(PlaysService);

  /** rows or cards, and what a card shows (kept on the device) */
  protected readonly view = viewShapePreference('jigsaw.roundsView');
  protected readonly cardInfo = cardInfoPreference('jigsaw.roundsCardInfo');
  /** the games of the user who plays, over all the jigsaws, a batch at a time (null: nobody is known yet; none: the user has none) */
  protected readonly games = signal<Batches<UserGame> | null>(null);

  constructor() {
    // a new list is read when a user plays (and again when another user is chosen). Only who plays is watched: reading the list looks at its own signals, which must not start this over (`untracked`).
    effect(() => {
      const me = this.users.user();
      untracked(() => {
        if (me) {
          const batches = new Batches<UserGame>((before) => this.plays.ofUserBatch(me.id, before).then(({ games, next }) => ({ items: games, next })));
          this.games.set(batches);
          void batches.read();
        }
        // nobody (a visitor with no account, or one whose account is gone): there are none to look for
        else {
          this.games.set(null);
          void this.users.load().then((found) => {
            if (found || this.users.user()) return;
            const none = new Batches<UserGame>(async () => ({ items: [] }));
            this.games.set(none);
            void none.read();
          });
        }
      });
    });
  }
}
