import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../../app/core/arriving-picture';
import { AccountAliases } from '../../../app/jigsaw/account-aliases';
import { CategoryTags } from '../../../app/jigsaw/category-tags/category-tags';
import { FavoritesService } from '../../../app/jigsaw/favorites.service';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { snapLevelOfJigsaw } from '../../../app/jigsaw/snap-level';
import { SolvedService } from '../../../app/jigsaw/solved.service';
import { pieceGrid } from '../../../app/models/shared/jigsaw';
import { JigsawCategories } from '../../../app/models/shared/category';
import { JigsawKinds } from '../../../app/models/shared/jigsaw-kind';
import { JigsawSummary } from '../../../app/models/shared/jigsaw-search';
import { TileShapes } from '../../../app/models/shared/tile-shape';

/** One jigsaw as a card: its picture, the name, for a ready jigsaw the pieces and the difficulty, and the details; how much of this is shown is the player's choice (`TileDetails`). Press it to open its puzzle, or, for a picture, the start of a round. **On the home page (`centrePlay`) only the middle of the picture does that**: a press anywhere else on the card opens the page of the picture, to change it or, for who may not, to look at it. */
@Component({
  selector: 'play-card',
  imports: [TranslocoDirective, RouterLink, DatePipe, CategoryTags, ArrivingPicture],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawCategories')],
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
  private readonly users = inject(JigsawUserService);

  readonly jigsaw = input.required<JigsawSummary>();
  /** only a press in the middle of the picture (a quarter of its area, `TileShapes.inPlayArea`) plays it: the home page */
  readonly centrePlay = input(false);
  /** the alias of the account the picture is from is stamped on it (not where the page says it once for all of them) */
  readonly stamp = input(true);
  /** the card is in the detail of this package: a press opens the page of the picture ready to be changed, not the start of a round */
  readonly editIn = input<string | null>(null);
  /** the card is on the page of this package and who looks owns the package: a press opens the page of the picture (to look at it and change it), with the way back to the package */
  readonly ownedIn = input<string | null>(null);
  /** the picture belongs to a package the person has not got: it has a lock; a press opens it to be looked at (no round is started there) */
  readonly locked = input(false);
  /** the picture is among others and comes from a package: the name of the package, for the tooltip of its mark, which leads to the package ('' when the name is not known; null: no mark) */
  readonly packageName = input<string | null>(null);
  /** the picture could not be read (a jigsaw can be made without one): the box is empty */
  protected readonly noPicture = signal(false);

  /** the heart was just pressed to make it a favorite: it pops (a card that is read with the heart already full stays still) */
  protected readonly popped = signal(false);

  /** The picture was pressed (a press by the keyboard has no place: it plays). */
  protected pressedPicture(event: MouseEvent): void {
    if (!this.centrePlay() || event.detail === 0) return this.show();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (TileShapes.inPlayArea((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)) this.show();
    else this.change();
  }

  protected pressedName(): void {
    if (this.centrePlay()) this.change();
    else this.show();
  }

  /** A press on the card beside its buttons and links: only where the middle of the picture alone plays does it do anything. */
  protected pressedBeside(event: MouseEvent): void {
    if (this.centrePlay() && !(event.target as Element).closest('button, a')) this.change();
  }

  /**
   * Where only the middle of the picture plays, a press elsewhere: the page of the picture, where its owner and an admin change it (and an admin classifies it) and others only look at it. **An admin on a
   * picture of a package that is not theirs only looks and classifies** (they have it as a buyer), which is done on the page before the puzzle.
   */
  private change(): void {
    const me = this.users.acting();
    const { id, ownerUid, packageId } = this.jigsaw();
    const buyingAdmin = !!packageId && this.users.isAdmin() && ownerUid !== me?.id;
    if (buyingAdmin) void this.router.navigate(['/play/round', id]);
    else void this.router.navigate(['/play/mine/picture', id], { queryParams: { from: 'list' } });
  }

  /** The card was pressed: it opens the page before the puzzle (`/play/round/:id`): a ready jigsaw is looked at there, and a picture, which is cut in each round, has its round chosen. */
  protected show(): void {
    const pack = this.editIn();
    if (pack) return void this.router.navigate(['/play/mine/picture', this.jigsaw().id], { queryParams: { package: pack } });
    const owned = this.ownedIn();
    if (owned) return void this.router.navigate(['/play/mine/picture', this.jigsaw().id], { queryParams: { view: owned } });
    void this.router.navigate(['/play/round', this.jigsaw().id]);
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
  /** it is in the category Recommended: a star in the top left corner of the picture says so */
  protected readonly isRecommended = computed(() => JigsawCategories.isChosen(this.jigsaw().categories ?? [], 'recommended'));
  /** the user has solved this jigsaw: a small mark in the corner of the picture says so */
  protected readonly isSolved = computed(() => this.solved.isSolved(this.jigsaw().id));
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
