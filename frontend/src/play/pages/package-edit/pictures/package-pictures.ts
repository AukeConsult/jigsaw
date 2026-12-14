import { PICTURES_ICON } from '../../../../app/jigsaw/picture-icon';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { FeedAdminService } from '../../../../app/jigsaw/feed-admin.service';
import { JigsawBatch } from '../../../../app/jigsaw/jigsaw-batch/jigsaw-batch';
import { JigsawUserService } from '../../../../app/jigsaw/jigsaw-user.service';
import { JigsawService } from '../../../../app/jigsaw/jigsaw.service';
import { JigsawSummary } from '../../../../app/models/shared/jigsaw-search';
import { Locations } from '../../../../app/models/shared/location';
import { TileShapes } from '../../../../app/models/shared/tile-shape';
import { TileSizeSwitch } from '../../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { TileDetailsSwitch } from '../../../../app/jigsaw/tile-details-switch/tile-details-switch';
import { LoadMore } from '../../../../app/load-more/load-more';
import { Revealed } from '../../../../app/load-more/revealed';
import { PlayCard } from '../../../components/play-card/play-card';
import { PlayChoosePictures } from './choose-pictures';
import { PackageInEdit } from '../package-in-edit';

/**
 * **The contents of the second tab of the page of a package** (`/play/mine/packages/:id/pictures`), for the one who wrote it (or an admin): the pictures that are in it and the upload of more. The pictures are ordinary
 * pictures (the same collection as every other) that are linked to the package (`packageId`); here they are looked at as cards in their own shapes, a press on one opens the page of the picture to change it, and each can be **taken out** of the package (it is then private, and its owner's alone) or deleted for good. **Many files are chosen at once** (the component
 * `app-jigsaw-batch`, in its mode for a package: only pictures, each linked to the package; the AI sets its name and categories), and the list is read again as each one is made.
 * Under that, **pictures that are uploaded already can be chosen and moved into the package** (`play-choose-pictures`).
 */
@Component({
  selector: 'play-package-pictures',
  imports: [TranslocoDirective, PlayCard, JigsawBatch, PlayChoosePictures, LoadMore, TileSizeSwitch, TileDetailsSwitch],
  providers: [provideTranslocoScope('play', 'jigsawUser')],
  host: { class: 'd-block' },
  templateUrl: './package-pictures.html',
})
export class PlayPackagePictures {
  /** the icon of pictures, as everywhere */
  protected readonly picturesIcon = PICTURES_ICON;
  protected readonly id = inject(ActivatedRoute).parent!.snapshot.paramMap.get('id') ?? '';
  private readonly page = inject(PackageInEdit);
  /** where the package is from, offered for the pictures that are uploaded into it */
  protected readonly packageLocation = computed(() => Locations.kept(this.page.item()?.data ?? {}));
  private readonly admin = inject(FeedAdminService);
  private readonly jigsaws = inject(JigsawService);
  private readonly users = inject(JigsawUserService);
  /** said once: the person comes straight from saving the new package */
  protected readonly arrived: boolean;

  protected readonly pictures = signal<JigsawSummary[] | null>(null);
  /** the pictures are drawn a part at a time, the next part as the end of the list comes near */
  protected readonly revealed = new Revealed(() => this.pictures() ?? []);
  /** the width of a picture's tile for each unit of its height */
  protected shapeOf(picture: JigsawSummary): number {
    return TileShapes.of(picture.width, picture.height);
  }
  /** the picture that Delete or Take out was pressed on, and which of the two, waiting for "Yes" */
  protected readonly asked = signal<{ id: string; what: 'delete' | 'out' } | null>(null);
  /** what could not be done the last time (null: nothing) */
  protected readonly failed = signal<'delete' | 'out' | null>(null);
  /** the choice of one's own pictures under the upload: it is read again when a picture comes out */
  private readonly choose = viewChild(PlayChoosePictures);

  constructor() {
    this.arrived = this.page.arrived;
    this.page.arrived = false;
    void this.reload();
  }

  /** The pictures are read again (after one is made or deleted). */
  protected async reload(): Promise<void> {
    try {
      this.pictures.set(await this.admin.pictures(this.id));
      this.page.pictureCount.set(this.pictures()!.length);
    } catch {
      this.pictures.set(this.pictures() ?? []);
    }
  }

  /** "Yes" was pressed: the picture is deleted for good, or taken out of the package. */
  protected async confirm(picture: JigsawSummary): Promise<void> {
    const me = this.users.acting();
    const what = this.asked()?.what;
    this.asked.set(null);
    this.failed.set(null);
    if (!me || !what) return;
    try {
      await (what === 'delete' ? this.jigsaws.removeAs(picture.id, me.id) : this.jigsaws.takeOutOfPackage(picture.id, me.id));
      await this.reload();
      if (what === 'out') this.choose()?.reread();
    } catch {
      this.failed.set(what);
    }
  }
}
