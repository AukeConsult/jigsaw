import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, inject, input, model, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../core/arriving-picture';
import { tr } from '../../core/i18n';
import { clockOf } from '../duration';
import { ImageOf, JigsawImageService } from '../jigsaw-image.service';
import { JigsawWords } from '../jigsaw-words.service';
import { PlaysService, UserGame } from '../plays.service';
import { CardInfo, ViewShape, ViewSwitch } from '../view-switch/view-switch';

/**
 * **A list of rounds of many jigsaws**, framed by My rounds and by everybody's rounds: on top the switches for rows or cards (and, for cards, only the picture or also its info), then a row or a card for each round with
 * the picture, the name, going or solved and how many pieces are in place, when it was started and the time played. A round of the user's own (`me`) has Continue (or Look, for a solved one), Delete (asked first) and
 * who sees it, View public or View private (both saved here, at once); another's is only looked at. A press on a row or a card opens that very round. The page reads the rounds (`[(games)]`) and owns and keeps the two
 * choices of the view (`[(view)]`, `[(cardInfo)]`).
 */
@Component({
  selector: 'app-round-list',
  imports: [DatePipe, NgTemplateOutlet, RouterLink, TranslocoDirective, ViewSwitch, ArrivingPicture],
  providers: [provideTranslocoScope('jigsawUser', 'jigsawPage')],
  host: { class: 'd-block' },
  templateUrl: './round-list.html',
})
export class RoundList {
  private readonly images = inject(JigsawImageService);
  private readonly plays = inject(PlaysService);
  protected readonly texts = inject(JigsawWords);

  readonly games = model.required<UserGame[]>();
  /** the UID of the user who looks: their rounds are their own (nothing: nobody) */
  readonly me = input<string | null>();
  /** who plays each round is said (a list of more than one player's rounds) */
  readonly players = input(false);
  /** the puzzle is told it was opened from everybody's rounds, so its menu has the way back to them */
  readonly from = input<'rounds'>();
  readonly view = model.required<ViewShape>();
  readonly cardInfo = model.required<CardInfo>();

  /** a time played, as a clock (`12:34`) */
  protected readonly clock = clockOf;
  /** the jigsaws whose picture could not be read (an empty box is shown) */
  protected readonly noPicture = signal<ReadonlySet<string>>(new Set());
  /** the game whose Delete button was pressed and waits for "Yes" */
  protected readonly confirmingPlayId = signal<string | null>(null);
  /** the round whose choice of who sees it is being saved */
  protected readonly savingPlayId = signal<string | null>(null);
  /** something was not saved or deleted (said above the list) */
  protected readonly error = signal('');

  protected mine(game: UserGame): boolean {
    return game.play.userId === this.me();
  }

  /** The round of the user's own is deleted for good (the jigsaw and the other rounds stay). */
  protected async remove(game: UserGame): Promise<void> {
    this.confirmingPlayId.set(null);
    this.error.set('');
    try {
      await this.plays.remove(game.jigsaw.id, game.play.id);
      this.games.update((all) => all.filter((g) => g.play.id !== game.play.id));
    } catch {
      this.error.set(tr('jigsawUser.couldNotDelete', 'Could not delete the round: try again.'));
    }
  }

  /** Who sees the round of the user's own: everybody (public) or only they (private); what is not saved goes back. */
  protected async setPrivate(game: UserGame, isPrivate: boolean): Promise<void> {
    this.savingPlayId.set(game.play.id);
    this.error.set('');
    const put = (play: UserGame['play']) => this.games.update((all) => all.map((g) => (g.play.id === game.play.id ? { ...g, play } : g)));
    try {
      put(await this.plays.setPrivate(game.jigsaw.id, game.play.id, isPrivate));
    } catch {
      put({ ...game.play }); // the choice goes back to what is saved
      this.error.set(tr('jigsawUser.couldNotSetPrivacy', 'Could not change who sees the round: try again.'));
    } finally {
      this.savingPlayId.set(null);
    }
  }

  /** Where a round opens: the puzzle of the jigsaw. */
  protected link(jigsawId: string): string[] {
    return ['/play/jigsaw', jigsawId];
  }

  /** the puzzle is told which round to open, and where it is opened from */
  protected query(game: UserGame): { round: string; from?: 'rounds' } {
    const from = this.from();
    return { round: game.play.id, ...(from ? { from } : {}) };
  }

  protected pictureUrl(jigsaw: ImageOf): string {
    return this.images.thumbUrl(jigsaw);
  }

  protected lacksPicture(jigsawId: string): void {
    this.noPicture.update((now) => new Set([...now, jigsawId]));
  }
}
