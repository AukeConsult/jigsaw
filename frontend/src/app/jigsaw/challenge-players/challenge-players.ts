import { Component, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PlaySpec } from '../../models/shared/play';
import { clockOf } from '../duration';
import { AccountLink } from '../account-link/account-link';

/**
 * **The results of a challenge, one line for each player** (the place, the player and the time, the best first: the order is the caller's, `Challenges.ranked`). The card of a challenge shows the top three of them in the tiny size; the page of
 * the challenge shows all of them in the size of the text (the size is the host's: the caller puts `tiny` on it, or not). The layout follows the width of the list itself (`.challenge-players` in `styles.scss`). `more` says how many are left out.
 */
@Component({
  selector: 'app-challenge-players',
  imports: [TranslocoDirective, AccountLink],
  providers: [provideTranslocoScope('play', 'jigsawPage')],
  host: { class: 'challenge-players d-block' },
  templateUrl: './challenge-players.html',
})
export class ChallengePlayers {
  /** the rounds, the best first */
  readonly rounds = input.required<readonly PlaySpec[]>();
  /** the UID of the user who looks: their round is marked */
  readonly me = input<string | null>();
  /** how many more rounds there are than are shown (none for the whole list) */
  readonly more = input(0);
  protected readonly clock = clockOf;
}
