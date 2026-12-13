import { Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../../../app/core/arriving-picture';
import { JigsawImageService } from '../../../../app/jigsaw/jigsaw-image.service';
import { JigsawUserService } from '../../../../app/jigsaw/jigsaw-user.service';
import { JigsawWords } from '../../../../app/jigsaw/jigsaw-words.service';
import { JigsawService } from '../../../../app/jigsaw/jigsaw.service';
import { LoadMore } from '../../../../app/load-more/load-more';
import { JigsawSummary } from '../../../../app/models/shared/jigsaw-search';
import { TileShapes } from '../../../../app/models/shared/tile-shape';
import { UserLevels } from '../../../../app/models/shared/user-level';

/** how many of one's pictures are read at a time */
const PAGE = 24;

/**
 * **Choose pictures that are uploaded already, for a package** (framed by the page of the pictures of a package, beside the upload of new ones): the account's own pictures that are in no package
 * (`PackageMoves`; the server says which; **not those on the front page, which only an admin takes off**), ticked in their own shapes and then **moved** into the package, all at once. It says so before anything is done, since a moved picture is public and leaves the other lists.
 */
@Component({
  selector: 'play-choose-pictures',
  imports: [TranslocoDirective, ArrivingPicture, LoadMore],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './choose-pictures.html',
})
export class PlayChoosePictures {
  readonly packageId = input.required<string>();
  /** one or more pictures were moved in: the page reads the pictures of the package again */
  readonly moved = output<void>();

  private readonly jigsaws = inject(JigsawService);
  private readonly users = inject(JigsawUserService);
  private readonly images = inject(JigsawImageService);
  private readonly texts = inject(JigsawWords);

  /** the choice is shown (the button that opens it is the page's, beside the upload) */
  readonly open = signal(false);
  /** the pictures that can be chosen, as far as they are read (null: not read yet) */
  private readonly pictures = signal<JigsawSummary[] | null>(null);
  protected readonly hasMore = signal(false);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly moving = signal(false);
  /** how many of the chosen ones could not be moved the last time */
  protected readonly notMoved = signal(0);
  private page = 0;

  protected readonly tiles = computed(() =>
    this.pictures()?.filter((picture) => !UserLevels.frontLocked(this.users.isAdmin(), picture)).map((picture) => ({ id: picture.id, url: this.images.thumbUrl(picture), shape: TileShapes.of(picture.width, picture.height), name: this.texts.of(picture).name, private: picture.visibility === 'owner' })) ?? null,
  );

  /** The button was pressed: the choice is shown, or put away again. */
  openOrClose(): void {
    if (this.open()) return this.close();
    this.open.set(true);
    this.notMoved.set(0);
    this.start();
  }

  protected close(): void {
    this.open.set(false);
  }

  /** There is another picture to choose from (one was taken out of the package): an open choice is read again. */
  reread(): void {
    if (this.open()) this.start();
  }

  /** read from the first page, nothing ticked */
  private ticket = 0;

  private start(): void {
    this.ticket++;
    this.page = 0;
    this.pictures.set(null);
    this.chosen.set(new Set());
    void this.more();
  }

  /** The next page of the pictures that can be chosen. */
  protected async more(): Promise<void> {
    const me = this.users.acting();
    if (!me) return;
    const ticket = this.ticket;
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      const found = await this.jigsaws.mineSearch(me.id, { sort: 'new', limit: PAGE, page: this.page + 1, movable: 1 });
      if (ticket !== this.ticket) return;
      this.page++;
      this.pictures.update((now) => [...(now ?? []), ...found.items]);
      this.hasMore.set(found.hasMore);
    } catch {
      if (ticket === this.ticket) this.loadFailed.set(true);
    } finally {
      if (ticket === this.ticket) this.loading.set(false);
    }
  }

  protected toggle(id: string): void {
    this.chosen.update((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** The ticked pictures are moved into the package. All moved: the choice is closed; else it is read again, and it says how many could not be moved. */
  protected async add(): Promise<void> {
    const me = this.users.acting();
    const ids = [...this.chosen()];
    if (!me || !ids.length || this.moving()) return;
    this.moving.set(true);
    const results = await Promise.allSettled(ids.map((id) => this.jigsaws.moveIntoPackage(id, this.packageId(), me.id)));
    const failed = results.filter((r) => r.status === 'rejected').length;
    this.moving.set(false);
    this.notMoved.set(failed);
    if (failed < ids.length) this.moved.emit();
    if (failed) this.start();
    else this.close();
  }
}
