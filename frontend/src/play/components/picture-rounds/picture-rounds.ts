import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { PlaysService, UserGame } from '../../../app/jigsaw/plays.service';
import { RoundList } from '../../../app/jigsaw/round-list/round-list';
import { viewShapePreference } from '../../../app/jigsaw/view-switch/view-switch';
import { PlaySpec, Plays } from '../../../app/models/shared/play';

/**
 * **The rounds that have been played of one picture**, framed into the page before the puzzle (`/play/round/:id`, everybody's picture) and into the page of a picture (`/play/mine/picture/:id`): the user's own first, as rows or cards (`app-round-list`,
 * the same list as My rounds and everybody's rounds, so a round has the same rules).
 * The challenge page (`/play/challenge/...`) frames it too, with only the rounds played with the same pieces as the challenge (`sameCutAs`).
 * Which rounds are listed is the server's to say (a private round only to its player and an admin; every round of a private or hidden picture is private).
 */
@Component({
  selector: 'play-picture-rounds',
  imports: [TranslocoDirective, RoundList],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './picture-rounds.html',
})
export class PictureRounds implements OnInit {
  private readonly plays = inject(PlaysService);
  protected readonly users = inject(JigsawUserService);
  private readonly jigsaws = inject(JigsawService);

  /** the picture whose rounds these are */
  readonly jigsawId = input.required<string>();
  /** nothing at all is shown while there is no round to list (the page already tells how much it has been played) */
  readonly quiet = input(false);
  /** only the rounds with the very same pieces as this one (`Plays.sameCut`) */
  readonly sameCutAs = input<PlaySpec>();
  /** a round of the user's own was deleted: what the page says about the picture may have changed */
  readonly removed = output<void>();
  /** the picture has a clock: the time played is shown (read with the rounds) */
  protected readonly timed = signal(true);

  /** the rounds, each with the picture, the user's own first (null: not read yet) */
  protected readonly games = signal<UserGame[] | null>(null);
  /** rows or cards (kept on the device) */
  protected readonly view = viewShapePreference('jigsaw.pictureRoundsView');
  protected readonly failed = signal(false);

  ngOnInit(): void {
    void this.load();
  }

  /** Reads the rounds (again, when the page has taken some away). */
  async load(): Promise<void> {
    await this.users.load();
    const id = this.jigsawId();
    const jigsaw = await this.jigsaws.get(id).catch(() => null);
    this.timed.set(jigsaw?.timed !== false);
    try {
      const me = this.users.player();
      const like = this.sameCutAs();
      const listed = (await this.plays.list(id)).filter((play) => !like || Plays.sameCut(play, like));
      const of = jigsaw ? { ...jigsaw, ...(Plays.onlyPrivate(jigsaw) ? { onlyPrivate: true as const } : {}) } : { id, name: '' };
      const all = listed.map((play) => ({ play, jigsaw: of }));
      this.games.set([...all.filter((g) => g.play.userId === me), ...all.filter((g) => g.play.userId !== me)]);
      this.failed.set(false);
    } catch {
      this.failed.set(true);
      this.games.set([]);
    }
  }

  /** A round of the user's own was changed or deleted in the list. */
  protected updated(games: UserGame[]): void {
    const fewer = games.length < (this.games()?.length ?? 0);
    this.games.set(games);
    if (fewer) this.removed.emit();
  }
}
