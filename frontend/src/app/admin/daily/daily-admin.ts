import { BackLink } from '../../back-link/back-link';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { refusalText } from '../../core/reason';
import { tr } from '../../core/i18n';
import { FeedService, isPicture } from '../../jigsaw/feed.service';
import { JigsawImageService } from '../../jigsaw/jigsaw-image.service';
import { JigsawWords } from '../../jigsaw/jigsaw-words.service';
import { SNAP_LEVELS, snapLevelOf } from '../../jigsaw/snap-level';
import { DailyPictures } from '../../models/shared/daily-picture';
import { JigsawCut } from '../../models/shared/jigsaw';
import { JigsawSummary } from '../../models/shared/jigsaw-search';
import { Plays } from '../../models/shared/play';
import { DailyAdminService, DailyListed } from '../../jigsaw/daily-admin.service';

const DAY = 24 * 60 * 60 * 1000;

/**
 * **The daily picture, `/jigsaw/daily`** (an admin's): choose the picture, the number of pieces and the difficulty for a day, today or later, as far ahead as wanted. **A day has one choice at most** (a new choice for a
 * day takes the place of the old); **a day with none gets a picture of class A by chance** with the preset cut (`DailyPictures`). The picture is found by words among those the home page lists. The checks are the service's.
 */
@Component({
  selector: 'app-daily-admin',
  imports: [TranslocoDirective, FormsModule, BackLink],
  providers: [provideTranslocoScope('userLevels'), provideTranslocoScope('jigsawLevels')],
  templateUrl: './daily-admin.html',
})
export class DailyAdmin {
  private readonly admin = inject(DailyAdminService);
  private readonly feed = inject(FeedService);
  private readonly images = inject(JigsawImageService);
  private readonly words = inject(JigsawWords);

  protected readonly levels = [...SNAP_LEVELS].reverse();
  /** the day it is (UTC), only to show which choice is for today and from when a date can be set: the service decides */
  protected readonly today = DailyPictures.dayOf(Date.now());

  protected readonly entries = signal<DailyListed[]>([]);
  protected readonly date = signal(DailyPictures.dayOf(Date.now() + DAY));
  protected readonly text = signal('');
  protected readonly found = signal<JigsawSummary[]>([]);
  protected readonly searched = signal(false);
  protected readonly picked = signal<JigsawSummary | null>(null);
  protected readonly key = signal('');
  protected readonly snapPercent = signal<number>(DailyPictures.SNAP_PERCENT);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  /** the numbers of pieces the picked picture has, the smallest first (the key is `columns x rows`) */
  protected readonly options = computed(() => {
    const j = this.picked();
    return j ? JigsawCut.pieceChoices(j.width, j.height).map((c) => ({ ...c, key: `${c.columns}x${c.rows}` })) : [];
  });

  constructor() {
    void this.read();
  }

  protected thumb(j: JigsawSummary): string {
    return this.images.thumbUrl(j);
  }

  protected name(j: JigsawSummary): string {
    return this.words.of(j).name;
  }

  /** the name of the level a stored difficulty is nearest to */
  protected level(percent: number): string {
    return snapLevelOf(percent);
  }

  private async read(): Promise<void> {
    try {
      this.entries.set(await this.admin.list());
    } catch (err) {
      this.error.set(refusalText(err, tr('userLevels.daily.couldNotRead', 'Could not read the choices.')));
    }
  }

  protected async search(): Promise<void> {
    this.error.set('');
    try {
      const answer = await this.feed.home({ kinds: ['picture'], text: this.text().trim() || null, limit: 12, page: 1 });
      this.found.set(answer.tiles.flatMap((tile) => (isPicture(tile.item) && !tile.item.summary.packageId ? [tile.item.summary] : [])));
    } catch (err) {
      this.error.set(refusalText(err, tr('userLevels.daily.couldNotRead', 'Could not read the choices.')));
    }
    this.searched.set(true);
  }

  /** a picture is picked: with the number of pieces nearest the preset, and medium (or the cut of a choice that is being changed) */
  protected pick(j: JigsawSummary, cut?: { columns: number; rows: number }, snapPercent?: number): void {
    this.picked.set(j);
    const near = cut ?? Plays.choiceNear(this.options(), DailyPictures.PIECES);
    this.key.set(near ? `${near.columns}x${near.rows}` : '');
    this.snapPercent.set(snapPercent ?? DailyPictures.SNAP_PERCENT);
  }

  /** a choice already made is put in the form, to be changed */
  protected edit(listed: DailyListed): void {
    if (!listed.picture) return;
    this.date.set(listed.entry.date);
    this.pick(listed.picture, listed.entry, listed.entry.snapPercent);
  }

  protected async save(): Promise<void> {
    const j = this.picked();
    const [columns, rows] = this.key().split('x').map(Number);
    if (!j || !columns || !rows || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.admin.put({ date: this.date(), jigsawId: j.id, columns, rows, snapPercent: this.snapPercent() });
      await this.read();
    } catch (err) {
      this.error.set(refusalText(err, tr('userLevels.daily.couldNotSave', 'Could not save the choice.')));
    }
    this.busy.set(false);
  }

  protected async remove(date: string): Promise<void> {
    this.error.set('');
    try {
      await this.admin.remove(date);
      await this.read();
    } catch (err) {
      this.error.set(refusalText(err, tr('userLevels.daily.couldNotSave', 'Could not save the choice.')));
    }
  }
}
