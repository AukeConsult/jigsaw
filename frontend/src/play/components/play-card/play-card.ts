import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../../app/core/arriving-picture';
import { AccountAliases } from '../../../app/jigsaw/account-aliases';
import { CategoryTags } from '../../../app/jigsaw/category-tags/category-tags';
import { LocationTags } from '../../../app/jigsaw/location-tags/location-tags';
import { FavoritesService } from '../../../app/jigsaw/favorites.service';
import { FollowButton } from '../../../app/jigsaw/follow-button/follow-button';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { snapLevelOfJigsaw } from '../../../app/jigsaw/snap-level';
import { SolvedService } from '../../../app/jigsaw/solved.service';
import { pieceGrid } from '../../../app/models/shared/jigsaw';
import { JigsawKinds } from '../../../app/models/shared/jigsaw-kind';
import { Follows } from '../../../app/models/shared/follow';
import { JigsawSummary } from '../../../app/models/shared/jigsaw-search';
import { JigsawVisibilities } from '../../../app/models/shared/jigsaw-settings';
import { RoundsStar } from '../rounds-star/rounds-star';
import { SharePicture } from '../share-picture/share-picture';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';

/** One jigsaw as a card: its picture, the name, for a ready jigsaw the pieces and the difficulty, and the details; how much of this is shown is the player's choice (`TileDetails`). Press it to open its puzzle, or, for a picture, the start of a round. On the home page (`wholeCard`) a press anywhere on the card does that, not only on the picture or the name; it is the same for everybody, also for who may change the picture (the page it opens leads on to that). */
@Component({
  selector: 'play-card',
  imports: [TranslocoDirective, RouterLink, DatePipe, CategoryTags, LocationTags, ArrivingPicture, RoundsStar, SharePicture, FollowButton, AccountLink],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawCategories'), provideTranslocoScope('jigsawUser')],
  templateUrl: './play-card.html',
  host: { class: 'd-block h-100' },
})
export class PlayCard {
  private readonly images = inject(JigsawImageService);
  private readonly texts = inject(JigsawWords);
  private readonly router = inject(Router);
  protected readonly favorites = inject(FavoritesService);
  private readonly solved = inject(SolvedService);
  private readonly aliases = inject(AccountAliases);

  readonly jigsaw = input.required<JigsawSummary>();
  /** a press anywhere on the card opens it, not only on the picture or the name: the home page */
  readonly wholeCard = input(false);
  /** the alias of the account the picture is from is stamped on it (not where the page says it once for all of them) */
  readonly stamp = input(true);
  /** the card is in the feed of an account (`/play/<alias>/list`): a small Share over the lower left corner of the picture, and the picture is followed when it is played from here */
  readonly fromFeed = input(false);
  /** the card is in the detail of this package: a press opens the page of the picture ready to be changed, not the start of a round */
  readonly editIn = input<string | null>(null);
  /** the card is on the page of this package and who looks owns the package: a press opens the page of the picture (to look at it and change it), with the way back to the package */
  readonly ownedIn = input<string | null>(null);
  /** the picture belongs to a package the person has not got: it has a lock; a press opens it to be looked at (no round is started there) */
  readonly locked = input(false);
  /** whoever looks has no account (or one without a name) and the picture is of a package: a press does not open it but says so (`asked`), and the page asks them to log on */
  readonly logonNeeded = input(false);
  /** the card was pressed while `logonNeeded` */
  readonly asked = output<void>();
  /** the card is on the page of an account (`/play/<alias>/list`, My page): what is on the front page has its own border, so it is told from what only those who follow or find the account see */
  readonly frontMark = input(false);
  protected readonly onFront = computed(() => this.frontMark() && JigsawVisibilities.onFrontPage(this.jigsaw().visibility));
  /** the picture is among others and comes from a package: the name of the package, for the tooltip of its mark, which leads to the package ('' when the name is not known; null: no mark) */
  readonly packageName = input<string | null>(null);
  /** a badge with the word Play lies on the top of the picture (2 to 4 pictures apart on the home page, `HomeFeed.playPlaces`); it takes no press, the card opens as it always does */
  readonly playMark = input(false);
  /** the picture could not be read (a jigsaw can be made without one): the box is empty */
  protected readonly noPicture = signal(false);

  /** the heart was just pressed to make it a favorite: it pops (a card that is read with the heart already full stays still) */
  protected readonly popped = signal(false);

  /** A press on the card beside its buttons and links: where the whole card is pressed (the home page) it is as a press on the picture. */
  protected pressedBeside(event: MouseEvent): void {
    if (this.wholeCard() && !(event.target as Element).closest('button, a, .share-menu, app-follow-button')) this.show();
  }

  /** The card was pressed: it opens the page before the puzzle (`/play/round/:id`): a ready jigsaw is looked at there, and a picture, which is cut in each round, has its round chosen. */
  protected show(): void {
    if (this.logonNeeded()) return void this.asked.emit();
    const pack = this.editIn();
    if (pack) return void this.router.navigate(['/play/mine/picture', this.jigsaw().id], { queryParams: { package: pack } });
    const owned = this.ownedIn();
    if (owned) return void this.router.navigate(['/play/mine/picture', this.jigsaw().id], { queryParams: { view: owned } });
    void this.router.navigate(['/play/round', this.jigsaw().id], this.fromFeed() ? { queryParams: { feed: 1 } } : {});
  }
  protected readonly pictureUrl = computed(() => this.images.thumbUrl(this.jigsaw()));
  /** the name and the description in the reader's language */
  protected readonly words = computed(() => this.texts.of(this.jigsaw()));
  /** the entry is only a picture: it is cut in each round */
  protected readonly isPicture = computed(() => JigsawKinds.isPicture(this.jigsaw()));
  protected readonly pieces = computed(() => {
    const j = this.jigsaw();
    const grid = pieceGrid(j.width, j.height, j.gridSize);
    return grid.columns * grid.rows;
  });
  /** the user has solved this jigsaw: a small mark in the corner of the picture says so */
  protected readonly isSolved = computed(() => this.solved.isSolved(this.jigsaw().id));
  protected readonly hearted = computed(() => this.favorites.available());
  /** Follow beside the heart (in its corner where there is none): only on a picture worth following (`Follows.worthFollowing`: owner public, in no package), also for somebody with no account, who is then asked for one */
  protected readonly followable = computed(() => Follows.worthFollowing(this.jigsaw()));
  protected readonly favorite = computed(() => this.favorites.isFavorite(this.jigsaw().id));
  protected readonly level = computed(() => snapLevelOfJigsaw(this.jigsaw()));
  /** the alias of the account the picture is from, or '' */
  protected readonly alias = computed(() => this.aliases.of(this.jigsaw().ownerUid));

  /** The heart is pressed: the jigsaw is a favorite, or not any more. It does not open the jigsaw. */
  protected toggleFavorite(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.popped.set(!this.favorite());
    void this.favorites.toggle(this.jigsaw().id);
  }
}
