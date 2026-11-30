import { Component, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PuzzelRound } from './puzzel-round';

/**
 * **What is written in the middle of the picture.** On another player's round, which can only be looked at, their name is stamped there and stays. When the round is finished (every piece is in its place) a note
 * says so, with the time the round took when it has a clock, and fades away after a few seconds (the time stays in the details of the round); over a stamp it is above it. The board puts both on the picture (`app-puzzel-board` hands it in), and it takes no clicks (`app-puzzel-banner` in `styles.scss`). It shows what the round (`PuzzelRound`, provided by
 * the page) has.
 */
@Component({
  selector: 'app-puzzel-banner',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawPlay', 'jigsawPage')],
  template: `
    <ng-container *transloco="let t">
      @if (round.solved()) {
        <div class="finished-note alert alert-success rounded-pill shadow fw-semibold text-nowrap mb-0" role="status">
          <i class="bi bi-trophy-fill me-2" aria-hidden="true"></i>{{ t('jigsawPlay.finishedTitle') || 'Finished!' }}
          @if (round.item()?.timed !== false) {
            <span class="fw-normal ms-2">{{ t('jigsawPlay.finishedTime', { time: round.clock() }) || 'Time: ' + round.clock() }}</span>
          }
        </div>
      }
      @if (round.viewOnly()) {
        <div class="player-stamp rounded-3 fw-semibold text-nowrap">
          <i class="bi bi-person-fill me-2" aria-hidden="true"></i>{{ round.play()?.userName || t('jigsawPage.someone') || 'Someone' }}
        </div>
      }
    </ng-container>
  `,
})
export class PuzzelBanner {
  protected readonly round = inject(PuzzelRound);
}
