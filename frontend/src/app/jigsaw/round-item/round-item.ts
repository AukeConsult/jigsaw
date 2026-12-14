import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../core/arriving-picture';
import { tr } from '../../core/i18n';
import { Challenges } from '../../models/shared/challenge';
import { PlaySpec, Plays } from '../../models/shared/play';
import { ChallengeButton } from '../challenge-button/challenge-button';
import { clockOf } from '../duration';
import { JigsawUserService } from '../jigsaw-user.service';
import { PlaysService } from '../plays.service';
import { CardInfo, ViewShape } from '../view-switch/view-switch';
import { AccountLink } from '../account-link/account-link';

/**
 * **One round of a jigsaw, as a row or a card of a list**: the one way a round is shown, with the same rules wherever it is (under a picture, in My rounds, in everybody's rounds). It says who plays it (**Yours**, a blue badge beside the name, or their
 * name; left out where all are the user's own), how many pieces of a going one are in place (a row shows it as a bar; a solved one has its time and pieces and no word or mark for being solved: in a list, only a going one is marked), the time played and when it was started. **A row and a card have one button** (a card with only the picture has Challenge and Delete on it instead): Continue for one's own that is going; Send challenge for one's own solved one that may be challenged; for another's solved one Take challenge (a game with the same settings starts at once) or, with no challenge to take, Play this (`others`); else Look; one's own has three dots that open the rest under it. A round of the user's own (`mine`) has Continue (or Look, for a solved one), Challenge, Delete
 * (asked first) and who sees it, Public or Private (both saved here, at once; not for a round of a private or hidden picture, which is private; **in a challenge only who made it chooses, for every round of it**), it says Public or Private in words; neither a row nor a card has a frame or a fill; another's is challenged or looked at. **Only Continue and Look open the puzzle of that very round.**
 * In a list of rounds of many jigsaws it also has the picture and the name of its jigsaw, and a press on the row or card shows the picture with its rounds (`/play/picture/:id`); under a picture, where both are
 * there already, a press does nothing. A card can show only the picture (`cardInfo`).
 */
@Component({
  selector: 'app-round-item',
  imports: [DatePipe, NgTemplateOutlet, RouterLink, TranslocoDirective, ArrivingPicture, ChallengeButton, AccountLink],
  providers: [provideTranslocoScope('jigsawPage', 'jigsawUser')],
  templateUrl: './round-item.html',
  host: {
    '[class.list-group-item]': "shape() === 'list'",
    '[class.round-row]': "shape() === 'list'",
    '[class.col]': "shape() === 'cards'",
    '[class.round-play]': "shape() === 'list'",
  },
})
export class RoundItem {
  private readonly plays = inject(PlaysService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** an account without a name shares nothing: its rounds are its own, and there is no choice of who sees them */
  protected readonly nameless = inject(JigsawUserService).anonymous;

  readonly game = input.required<PlaySpec>();
  readonly jigsawId = input.required<string>();
  /** the round is the user's own (the others can be looked at, not changed) */
  readonly mine = input(false);
  /** who plays it is said (a list that can have the rounds of more than one player) */
  readonly player = input(true);
  /** the round has a clock: the time played is shown, and it can be challenged */
  readonly timed = input(true);
  /** nothing of the jigsaw may be shared (hidden, or of a hidden package): no Challenge */
  readonly noShare = input<boolean>();
  /** the jigsaw is in a package */
  readonly packaged = input<boolean>();
  /** the rounds of the jigsaw are private (it is private or hidden): there is no choice of who sees this one */
  readonly onlyPrivate = input<boolean>();
  /** the picture is owner public: that is what a round that is not private is called */
  readonly ownerPublic = input<boolean>();
  /** the address of the picture of the jigsaw, and its name: for a list of rounds of many jigsaws */
  readonly picture = input<string>();
  readonly name = input<string>();
  /** a row of a list, or a card of a grid; and for a card only the picture or also what is told about the round */
  readonly shape = input<ViewShape>('list');
  readonly cardInfo = input<CardInfo>('info');
  /** a press on the row or card shows the picture and its rounds (a list of rounds of many jigsaws) */
  readonly opensPicture = input(false);
  /** the puzzle is told it was opened from everybody's rounds, so its menu has the way back to them */
  readonly from = input<'rounds'>();
  /** a card with only the picture has Take challenge on it (the list puts it on about one in three, `RoundList`); rows and cards with info always have it */
  readonly offersTake = input(true);

  /** who sees the round was changed: the round as it is saved now */
  readonly changed = output<PlaySpec>();
  /** the round was deleted */
  readonly removed = output<void>();

  /** a time played, as a clock (`12:34`) */
  protected readonly clock = clockOf;
  /** the picture could not be read: its box is left empty */
  protected readonly noPicture = signal(false);
  /** Delete was pressed and waits for "Yes" */
  protected readonly confirming = signal(false);
  /** what else can be done with a row of one's own is shown under it (the three dots) */
  protected readonly more = signal(false);
  /** the choice of who sees it is being saved */
  protected readonly saving = signal(false);
  /** something was not saved or deleted */
  protected readonly error = signal('');

  /** how much of the picture is in place, in per cent */
  protected done(): number {
    const { matched, total } = this.game();
    return total ? (100 * matched) / total : 0;
  }

  /** The rest of a row is opened or closed; a Delete that was not answered is forgotten. */
  protected toggleMore(): void {
    this.confirming.set(false);
    this.more.update((now) => !now);
  }

  /** the round has Challenge when it is the user's own: it is against the clock and may be shared */
  protected challengeable(): boolean {
    return !this.noShare() && this.timed();
  }

  /** the one button of another's round (`Challenges.othersButton`); nothing for one's own, which has its own buttons */
  protected others(): 'take' | 'play' | null {
    return this.mine() ? null : Challenges.othersButton(this.game(), { noShare: this.noShare(), untimed: !this.timed(), packaged: this.packaged() });
  }

  /** Play this leads to the page before the puzzle; a list under a picture may be on that very page, where the choosing is at the top: it is brought into sight */
  protected toTop(): void {
    this.host.nativeElement.closest('.play-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** where it leads: the challenge page of the round, where the person presses to take it */
  protected challengeLink(): string[] {
    return ['/play/challenge', this.jigsawId(), this.game().id];
  }

  protected challengeQuery(): { from?: 'rounds' } {
    const from = this.from();
    return from ? { from } : {};
  }

  /** the user says who sees this round: not when it is in a challenge somebody else made */
  protected chooses(): boolean {
    return Plays.choosesPrivacy(this.game());
  }

  /** where a press on the row or card leads: the picture with its rounds */
  protected pictureLink(): string[] {
    return ['/play/picture', this.jigsawId()];
  }

  /** where Continue and Look lead: the puzzle of the jigsaw */
  protected link(): string[] {
    return ['/play/jigsaw', this.jigsawId()];
  }

  /** the puzzle is told which round to open, and where it is opened from */
  protected query(): { round: string; from?: 'rounds' } {
    const from = this.from();
    return { round: this.game().id, ...(from ? { from } : {}) };
  }

  /** The round of the user's own is deleted for good (the jigsaw and the other rounds stay). */
  protected async remove(): Promise<void> {
    this.confirming.set(false);
    this.error.set('');
    try {
      await this.plays.remove(this.jigsawId(), this.game().id);
      this.removed.emit();
    } catch {
      this.error.set(tr('jigsawUser.couldNotDelete', 'Could not delete the game: try again.'));
    }
  }

  /** Who sees the round of the user's own: everybody (public) or only they (private); what is not saved goes back. */
  protected async setPrivate(isPrivate: boolean): Promise<void> {
    const round = this.game();
    this.saving.set(true);
    this.error.set('');
    try {
      this.changed.emit(await this.plays.setPrivate(this.jigsawId(), round.id, isPrivate));
    } catch {
      this.changed.emit({ ...round }); // the choice goes back to what is saved
      this.error.set(tr('jigsawUser.couldNotSetPrivacy', 'Could not change who sees the game: try again.'));
    } finally {
      this.saving.set(false);
    }
  }
}
