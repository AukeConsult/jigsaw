import { Component, OnInit, inject, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BackLink } from '../../../app/back-link/back-link';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { PlaysService, UserGame } from '../../../app/jigsaw/plays.service';
import { LoadMore } from '../../../app/load-more/load-more';
import { RoundList } from '../../../app/jigsaw/round-list/round-list';
import { cardInfoPreference, viewShapePreference } from '../../../app/jigsaw/view-switch/view-switch';

/**
 * The page of the route `/play/rounds`: **everybody's public rounds**, the last worked on first, as rows or cards (`app-round-list`, with who plays each). Another player's round is looked at; the user's own
 * is marked, gone on with, made public or private, or deleted, and is listed also when it is private. Which rounds are listed is the server's to say (`GET /jigsaw-rounds`); They are read a batch at a time, the older ones as the end of the list comes near (`app-load-more`, as on the home page).
 */
@Component({
  selector: 'play-rounds',
  imports: [TranslocoDirective, BackLink, RoundList, LoadMore],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './rounds.html',
})
export class PlayRounds implements OnInit {
  private readonly plays = inject(PlaysService);
  protected readonly users = inject(JigsawUserService);

  /** rows or cards, and what a card shows (kept on the device) */
  protected readonly view = viewShapePreference('jigsaw.allRoundsView');
  protected readonly cardInfo = cardInfoPreference('jigsaw.allRoundsCardInfo');

  /** the rounds read so far */
  protected readonly games = signal<UserGame[]>([]);
  /** what to ask for the rounds before them (nothing: there are no more) */
  protected readonly next = signal<number | undefined>(undefined);
  protected readonly reading = signal(true);
  protected readonly failed = signal(false);

  async ngOnInit(): Promise<void> {
    await this.users.load(); // who asks is known first: the user's own rounds are marked
    await this.read();
  }

  /** Reads the first batch of rounds, or the one before those that are shown. */
  protected async read(): Promise<void> {
    this.reading.set(true);
    this.failed.set(false);
    try {
      const { games, next } = await this.plays.ofAll(this.next());
      this.games.update((now) => [...now, ...games]);
      this.next.set(next);
    } catch {
      this.failed.set(true);
    }
    this.reading.set(false);
  }
}
