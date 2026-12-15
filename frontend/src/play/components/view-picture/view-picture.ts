import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { LocationMap } from '../../../app/jigsaw/location-map/location-map';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../../app/core/arriving-picture';
import { CategoryTags } from '../../../app/jigsaw/category-tags/category-tags';
import { LocationTags } from '../../../app/jigsaw/location-tags/location-tags';
import { FollowButton } from '../../../app/jigsaw/follow-button/follow-button';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { snapLevelOfJigsaw } from '../../../app/jigsaw/snap-level';
import { pieceGrid } from '../../../app/models/shared/jigsaw';
import { Follows } from '../../../app/models/shared/follow';
import { JigsawSpec } from '../../../app/models/shared/jigsaw-settings';
import { RoundsStar } from '../rounds-star/rounds-star';
import { SharePicture } from '../share-picture/share-picture';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';

/**
 * **A picture looked at** (the top of the page before the puzzle): its name, the picture in its own shape with no box round it and **Share stamped on it** (`play-share-picture`; not for a picture that is not sent), and under it, in tiny letters and with no frame, its text: how big it is, when it was added
 * and, for a picture of a package, the package, which is a way to it; and **the facts about it**, always shown: in the same line, as many on a line as there is room for, the pieces, the difficulty and the clock of a ready jigsaw (a picture is cut in each round), the motive difficulty, the categories and who made it (a way to the pictures of that account, `/play/<alias>/list`),
 * and under the line the description. The name and the description are in the reader's language.
 */
@Component({
  selector: 'play-view-picture',
  imports: [TranslocoDirective, RouterLink, DatePipe, ArrivingPicture, CategoryTags, LocationTags, SharePicture, RoundsStar, FollowButton, AccountLink, LocationMap],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawList'), provideTranslocoScope('jigsawLevels')],
  host: { class: 'd-block' },
  templateUrl: './view-picture.html',
})
export class ViewPicture {
  readonly jigsaw = input.required<JigsawSpec>();
  /** the name of the package the picture is in, in the language that is chosen ('' for a picture of no package, or until it is read) */
  readonly packageName = input('');

  private readonly images = inject(JigsawImageService);
  private readonly texts = inject(JigsawWords);

  /** the picture could not be read (a jigsaw can be made without one) */
  protected readonly noPicture = signal(false);
  /** the map of where it is from is shown (the location was pressed) */
  protected readonly mapOpen = signal(false);
  protected readonly pictureUrl = computed(() => this.images.url(this.jigsaw()));
  protected readonly words = computed(() => this.texts.of(this.jigsaw()));
  protected readonly pieces = computed(() => {
    const j = this.jigsaw();
    const grid = pieceGrid(j.width, j.height, j.gridSize);
    return grid.columns * grid.rows;
  });
  protected readonly level = computed(() => snapLevelOfJigsaw(this.jigsaw()));
  /** Follow is offered for a picture worth following (`Follows.worthFollowing`: owner public, in no package) */
  protected readonly followable = computed(() => Follows.worthFollowing(this.jigsaw()));
}
