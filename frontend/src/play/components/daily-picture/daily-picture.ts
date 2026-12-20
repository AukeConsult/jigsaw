import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { DailyPictureService } from '../../../app/jigsaw/daily-picture.service';
import { JigsawExample } from '../../../app/jigsaw/jigsaw-example/jigsaw-example';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { SNAP_LEVELS, snapLevelOf } from '../../../app/jigsaw/snap-level';
import { SolvedService } from '../../../app/jigsaw/solved.service';
import { JigsawCut } from '../../../app/models/shared/jigsaw';
import { JigsawSettings } from '../../../app/models/shared/jigsaw-settings';
import { Plays } from '../../../app/models/shared/play';

/**
 * **The daily picture, on top of the home page**: one public picture of class A, the same for everybody for a day (`DailyPictures`, chosen by the service: by an admin, else by chance), shown **as large as the page allows but never higher than what is
 * seen of the window** (`.daily-picture`), cut into the pieces it will be played with (`app-jigsaw-example`, the shapes of the tabs drawn by chance: an example). **Play** starts a round at once with the number of
 * pieces and the difficulty the service says (an admin's choice, else 48 and medium; the round page does it, `?take=1`); **Hide** takes the card away until the page is loaded again, or the next UTC day, when it is shown again and read again, also in a tab that stayed open (`DailyPictureService.hidden`, not kept).
 */
@Component({
  selector: 'play-daily-picture',
  imports: [TranslocoDirective, RouterLink, JigsawExample],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawLevels')],
  templateUrl: './daily-picture.html',
  host: { class: 'd-block' },
})
export class DailyPicture {
  private readonly daily = inject(DailyPictureService);
  private readonly images = inject(JigsawImageService);
  private readonly texts = inject(JigsawWords);
  private readonly solved = inject(SolvedService);

  protected readonly lineWidth = JigsawSettings.DEFAULT_LINE_WIDTH;
  protected readonly lineColor = JigsawSettings.DEFAULT_LINE_COLOR;

  /** the picture to show: none after Hide */
  protected readonly jigsaw = computed(() => (this.daily.hidden() ? null : this.daily.picture()));

  /** the cut it is played with: the preset number of pieces, and the picture area that fits them exactly */
  protected readonly choice = computed(() => (this.jigsaw() ? this.daily.choice() : null));
  protected readonly layout = computed(() => {
    const j = this.jigsaw();
    const choice = this.choice();
    return j && choice ? JigsawCut.layoutOf(j.width, j.height, choice.columns, choice.rows) : null;
  });
  protected readonly pictureUrl = computed(() => {
    const j = this.jigsaw();
    return j ? this.images.url(j) : '';
  });
  protected readonly name = computed(() => {
    const j = this.jigsaw();
    return j ? this.texts.of(j).name : '';
  });
  /** what it is played with, told on the card: the number of pieces and the difficulty (the same words as where a round is chosen) */
  protected readonly pieces = computed(() => {
    const choice = this.choice();
    return choice ? choice.columns * choice.rows : 0;
  });
  protected readonly level = computed(() => {
    const choice = this.choice();
    const key = snapLevelOf(choice?.snapPercent ?? 0);
    return SNAP_LEVELS.find((l) => l.key === key) ?? SNAP_LEVELS[1];
  });
  /** where Play goes: the page before the puzzle, which starts the round at once with this choice */
  protected readonly query = computed(() => {
    const choice = this.choice();
    return choice ? { take: '1', ...Plays.choiceQuery(choice) } : {};
  });
  /** the person has solved this picture already (at some size): the round page would turn the start down, so Play is not offered */
  protected readonly isSolved = computed(() => {
    const j = this.jigsaw();
    return !!j && this.solved.isSolved(j.id);
  });

  constructor() {
    void this.daily.load(); // each time the home page is opened
  }

  protected hide(): void {
    this.daily.hide();
  }
}
