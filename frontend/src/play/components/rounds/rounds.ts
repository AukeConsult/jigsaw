import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { preferenceSignal } from '../../../app/core/preferences';
import { ChallengeList } from '../../../app/jigsaw/challenge-list/challenge-list';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { ChallengeCard, PlaysService, UserGame } from '../../../app/jigsaw/plays.service';
import { ROUND_ICON } from '../../../app/jigsaw/round-icon';
import { RoundList } from '../../../app/jigsaw/round-list/round-list';
import { cardInfoPreference, viewShapePreference } from '../../../app/jigsaw/view-switch/view-switch';
import { Batches } from '../../../app/load-more/batches';
import { LoadMore } from '../../../app/load-more/load-more';
import { ChallengeView } from '../challenge-view/challenge-view';
import { ROUNDS_KEYS, ROUNDS_SCOPE } from './rounds-scope';

/** The two lists: the rounds themselves, and the challenges they are linked by. */
const LISTS = ['rounds', 'challenges'] as const;
type List = (typeof LISTS)[number];

/**
 * **The lists of rounds: one component for the Rounds page and for My rounds** (`rounds-and-plays.md`, "Two lists of rounds"); the page that frames it gives it its scope (`ROUNDS_SCOPE`) and nothing else differs. One list is open at a time (the one chosen
 * last): **the heading names it and one button beside it goes to the other** (what the page says of itself, such as the notice of My rounds, goes under them). **Rounds**: the rounds, the last worked on first, as rows or cards (`app-round-list`); another player's round is looked at; the user's own is marked, gone on with, made public or private, or deleted. **Challenges**: one entry for each
 * challenge, as rows or cards like the rounds (`app-challenge-list`: the picture, the number of pieces and the difficulty, and the people who played it, the shortest time first; a press shows the challenge in place of the lists, as the same component
 * the page of a posted link is made of, `play-challenge-view`, with a way back to the lists, which stay as they were read). **Which rounds and challenges are listed is the service's to say** (`GET /jigsaw-rounds` and `GET /jigsaw-challenges`, with the
 * scope: `public` the public ones of everybody, `mine` all of the user's own and the challenges the user is in, private ones too); each list is read a batch at a time, the older ones as the end of the list comes near (`app-load-more`, as on the home
 * page), and a list is not read before it is opened. Each scope keeps its own choices on the device (`ROUNDS_KEYS`).
 */
@Component({
  selector: 'play-rounds',
  imports: [RouterLink, TranslocoDirective, RoundList, ChallengeList, ChallengeView, LoadMore],
  providers: [provideTranslocoScope('play', 'jigsawUser')],
  host: { class: 'd-block' },
  templateUrl: './rounds.html',
})
export class RoundsLists implements OnInit {
  private readonly plays = inject(PlaysService);
  protected readonly users = inject(JigsawUserService);
  protected readonly scope = inject(ROUNDS_SCOPE);
  private readonly keys = ROUNDS_KEYS[this.scope];

  /** only the games and challenges on the pictures of this account (`/play/<alias>/rounds`); none: everybody's, or the user's own by the scope */
  readonly account = input<string>();

  /** the list that is open (kept on the device) */
  protected readonly shown = preferenceSignal<List>(this.keys.shown, 'rounds', (v): v is List => LISTS.some((l) => l === v));
  /** rows or cards, and what a card shows (kept on the device) */
  protected readonly view = viewShapePreference(this.keys.view);
  protected readonly cardInfo = cardInfoPreference(this.keys.cardInfo);
  /** the same two choices for the challenges (kept on the device) */
  protected readonly challengeView = viewShapePreference(this.keys.challengeView);
  protected readonly challengeCardInfo = cardInfoPreference(this.keys.challengeCardInfo);

  /** nobody plays (a visitor with no account yet): the user's own rounds are none, and nothing is asked for them */
  private none(): boolean {
    return this.scope === 'mine' && !this.users.player();
  }

  protected readonly rounds = new Batches<UserGame>(async (before) => {
    if (this.none()) return { items: [] };
    const { games, next } = await this.plays.rounds(this.scope, before, this.account());
    return { items: games, next };
  });
  protected readonly challenges = new Batches<ChallengeCard>(async (before) => {
    if (this.none()) return { items: [] };
    const { challenges, next } = await this.plays.challenges(this.scope, before, this.account());
    return { items: challenges, next };
  });

  /** the challenge that is shown in place of the lists (pressed in the list of challenges), or none; the lists are kept under it, as they were read */
  protected readonly challenge = signal<{ jigsawId: string; playId: string } | null>(null);

  /** the icon of a round, as everywhere */
  protected readonly roundIcon = ROUND_ICON;

  async ngOnInit(): Promise<void> {
    await this.users.load(); // who asks is known first: the user's own rounds are marked, and My rounds is theirs
    await this.open(this.shown());
  }

  /** Opens one of the two lists, and reads its first batch the first time it is opened. */
  protected async open(which: List): Promise<void> {
    this.challenge.set(null); // going to a list leaves an open challenge
    this.shown.set(which);
    const list = which === 'rounds' ? this.rounds : this.challenges;
    if (!list.started()) await list.read();
  }

  /** the rounds read so far, as the list of rounds changes them (one is made private, or deleted) */
  protected setGames(games: UserGame[]): void {
    this.rounds.items.set(games);
  }
}
