import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PlayLookSetup, PlayLooks } from '../../models/shared/play-look';
import { PlayLook } from '../play-look';
import { PlayLookChoice } from '../play-look-choice/play-look-choice';
import { PuzzelRound } from './puzzel-round';

/**
 * **The table, the pieces, the effects and the sound of the puzzle that is open.** **The table is the theme of the whole app: choosing it here changes the account's preference.** The pieces, effects and sound follow the preference until something of
 * them is chosen here: that is then this round's own, stored on the round, over the preference; "Use my preferences" takes it away again. The panel of the puzzle (the menu entry Table) shows it. Another player's round has nothing to choose.
 */
@Component({
  selector: 'app-round-look',
  imports: [TranslocoDirective, PlayLookChoice],
  providers: [provideTranslocoScope('jigsawPlay')],
  host: { class: 'd-block' },
  template: `
    <ng-container *transloco="let t">
      @if (round.play() && !round.viewOnly()) {
        <app-play-look-choice idPrefix="round" [value]="shown()" (changed)="choose($event)" />
        @if (round.ownLook()) {
          <p class="form-text mt-0 mb-2">{{ t('jigsawPlay.lookOwn') || 'The theme is your account’s. Pieces, effects and sound: only for this round.' }}</p>
          <button type="button" class="btn btn-sm btn-outline-secondary mb-3" (click)="round.setLook(null)"><i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>{{ t('jigsawPlay.lookReset') || 'Use my preferences' }}</button>
        } @else {
          <p class="form-text mt-0 mb-3">{{ t('jigsawPlay.lookFollows') || 'The theme is your account’s, for the whole app. The rest follows your preferences: what you change here is for this round only.' }}</p>
        }
      }
    </ng-container>
  `,
})
export class RoundLook {
  protected readonly round = inject(PuzzelRound);
  private readonly preference = inject(PlayLook);
  /** what the puzzle is shown with (`PlayLooks.shown`) */
  protected readonly shown = computed(() => PlayLooks.shown(this.round.ownLook(), this.preference.value()));

  /** One thing is chosen: the table is the account's; of anything else the round has its own from now, the rest as it was shown. */
  protected choose({ table, ...own }: Partial<PlayLookSetup>): void {
    if (table !== undefined) this.preference.set({ table });
    if (Object.keys(own).length) void this.round.setLook({ ...this.shown(), ...own });
  }
}
