import { Injectable, inject } from '@angular/core';
import { DEFAULT_PREFERENCES } from '../models/shared/default-preferences';
import { PartSize, PartSizes } from '../models/shared/part-size';
import { JigsawUserService } from './jigsaw-user.service';
import { accountChoice } from './kept-with-account';
import { TileDetails } from './tile-details';

/** **How big the player likes the picture tiles** (`PartSizes`): on the device, and with the account that plays (`tileSize`). The main page of the app says it, and the stylesheet puts more or fewer tiles in a row. */
@Injectable({ providedIn: 'root' })
export class PartSizeChoice {
  private readonly users = inject(JigsawUserService);
  private readonly details = inject(TileDetails);

  readonly tileSize = accountChoice(this.users, { key: 'jigsaw.tileSize', fallback: DEFAULT_PREFERENCES.tileSize, valid: PartSizes.is, theirs: (account) => account.tileSize, save: (tileSize) => this.users.keep({ tileSize }) });

  /** The player chooses another size: the tiles then say their words too (only the picture is chosen after the size, when it is wanted). */
  choose(size: PartSize): void {
    if (size === this.tileSize.value()) return;
    this.tileSize.set(size);
    this.details.set('details');
  }
}
