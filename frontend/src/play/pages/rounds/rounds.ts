import { ROUND_ICON } from '../../../app/jigsaw/round-icon';
import { Component, OnInit, inject, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BackLink } from '../../../app/back-link/back-link';
import { preferenceSignal } from '../../../app/core/preferences';
import { ChallengeView } from '../../components/challenge-view/challenge-view';
import { ChallengeList } from '../../../app/jigsaw/challenge-list/challenge-list';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { ChallengeCard, PlaysService, UserGame } from '../../../app/jigsaw/plays.service';
import { RoundList } from '../../../app/jigsaw/round-list/round-list';
import { cardInfoPreference, viewShapePreference } from '../../../app/jigsaw/view-switch/view-switch';
import { Batches } from '../../../app/load-more/batches';
import { LoadMore } from '../../../app/load-more/load-more';

/** The two tabs of the page: the rounds themselves, and the challenges they are linked by. */
const TABS = ['rounds', 'challenges'] as const;
type Tab = (typeof TABS)[number];

/**
 * The page of the route `/play/rounds`: **everybody's public rounds**, with two tabs at the top. **Rounds** (the one chosen last is open): the rounds the last worked on first, as rows or cards (`app-round-list`, with who plays each); another
 * player's round is looked at; the user's own is marked, gone on with, made public or private, or deleted, and is listed also when it is private. **Challenges**: one entry for each challenge, as rows or cards like the rounds (`app-challenge-list`: the picture, the number of pieces and the difficulty, and the people who played it, the shortest
 * time first; a press shows the challenge in place of the lists, as the same component the page of a posted link is made of, `play-challenge-view`, with a way back to the lists, which stay as they were read). Which rounds and challenges are listed is the server's to say (`GET /jigsaw-rounds`, `GET /jigsaw-challenges`); each tab is read a batch at a time, the older ones as the end of the list comes near
 * (`app-load-more`, as on the home page), and a tab is not read before it is opened.
 */
@Component({
  selector: 'play-rounds',
  imports: [TranslocoDirective, BackLink, RoundList, ChallengeList, ChallengeView, LoadMore],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './rounds.html',
})
export class PlayRounds implements OnInit {
  private readonly plays = inject(PlaysService);
  protected readonly users = inject(JigsawUserService);

  /** the tab that is open (kept on the device) */
  protected readonly tab = preferenceSignal<Tab>('jigsaw.allRoundsTab', 'rounds', (v): v is Tab => TABS.some((t) => t === v));
  /** rows or cards, and what a card shows (kept on the device) */
  protected readonly view = viewShapePreference('jigsaw.allRoundsView');
  protected readonly cardInfo = cardInfoPreference('jigsaw.allRoundsCardInfo');
  /** the same two choices for the challenges (kept on the device) */
  protected readonly challengeView = viewShapePreference('jigsaw.allChallengesView');
  protected readonly challengeCardInfo = cardInfoPreference('jigsaw.allChallengesCardInfo');

  protected readonly rounds = new Batches<UserGame>(async (before) => {
    const { games, next } = await this.plays.ofAll(before);
    return { items: games, next };
  });
  protected readonly challenges = new Batches<ChallengeCard>(async (before) => {
    const { challenges, next } = await this.plays.challengesOfAll(before);
    return { items: challenges, next };
  });

  /** the challenge that is shown in place of the lists (pressed in the Challenges tab), or none; the lists are kept under it, as they were read */
  protected readonly challenge = signal<{ jigsawId: string; playId: string } | null>(null);

  protected readonly tabs = TABS;
  /** the icon of a round, as everywhere */
  protected readonly roundIcon = ROUND_ICON;

  async ngOnInit(): Promise<void> {
    await this.users.load(); // who asks is known first: the user's own rounds are marked
    await this.open(this.tab());
  }

  /** Opens a tab, and reads its first batch the first time it is opened. */
  protected async open(tab: Tab): Promise<void> {
    this.challenge.set(null); // a tab pressed leaves an open challenge
    this.tab.set(tab);
    const list = tab === 'rounds' ? this.rounds : this.challenges;
    if (!list.started()) await list.read();
  }

  /** the rounds read so far, as the list of rounds changes them (one is made private, or deleted) */
  protected setGames(games: UserGame[]): void {
    this.rounds.items.set(games);
  }
}
