import { Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawUserService } from '../jigsaw-user.service';
import { PlaysService, UserGame } from '../plays.service';
import { cardInfoPreference, viewShapePreference } from '../view-switch/view-switch';
import { RoundList } from '../round-list/round-list';

/**
 * **The list of the rounds the user has played** (`/play/mine/rounds`): it reads them and shows them with `app-round-list` (rows or cards, Continue or Look, Delete, who sees each). Nothing played yet says so, with the way to begin.
 */
@Component({
  selector: 'app-my-round-list',
  imports: [RouterLink, TranslocoDirective, RoundList],
  providers: [provideTranslocoScope('jigsawUser')],
  templateUrl: './my-round-list.html',
})
export class MyRoundList {
  protected readonly users = inject(JigsawUserService);
  private readonly plays = inject(PlaysService);

  /** rows or cards, and what a card shows (kept on the device) */
  protected readonly view = viewShapePreference('jigsaw.roundsView');
  protected readonly cardInfo = cardInfoPreference('jigsaw.roundsCardInfo');
  /** the games of the user who plays, over all the jigsaws (null: not read yet) */
  protected readonly games = signal<UserGame[] | null>(null);
  protected readonly gamesFailed = signal(false);

  constructor() {
    // the games are read when a user plays (and again when another user is chosen)
    effect(() => {
      const me = this.users.user();
      this.games.set(null);
      this.gamesFailed.set(false);
      if (me) void this.loadGames(me.id);
      // nobody (a visitor with no account, or one whose account is gone): there are none to look for
      else void this.users.load().then((found) => (found || this.users.user() ? undefined : this.games.set([])));
    });
  }

  private async loadGames(userId: string): Promise<void> {
    try {
      const games = await this.plays.ofUser(userId);
      if (this.users.user()?.id === userId) this.games.set(games);
    } catch {
      this.gamesFailed.set(true);
      this.games.set([]);
    }
  }
}
