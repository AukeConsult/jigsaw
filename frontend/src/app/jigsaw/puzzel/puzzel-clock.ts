import { Component, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PuzzelRound } from './puzzel-round';

/**
 * **The running time on top of the puzzle**, at the top of the working area and centred over the board (the picture area), of a timed round (the same time as in the details of the round: it stands still when the round is finished or only looked at). It is part
 * of the play (the board takes it in its `board-top` place): the pieces lie over it, and it never takes a press (`pe-none`), so nothing of how a piece is moved is changed by it.
 */
@Component({
  selector: 'app-puzzel-clock',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawShell')],
  host: { class: 'd-block pe-none' },
  template: `
    @if (round.item()?.timed !== false) {
      <div class="badge bg-transparent text-body text-nowrap mt-1" role="timer" *transloco="let t">
        <i class="bi bi-stopwatch me-1" aria-hidden="true"></i><span class="visually-hidden">{{ t('jigsawShell.timePlayed') || 'Time played' }}: </span><span class="font-monospace">{{ round.clock() }}</span>
      </div>
    }
  `,
})
export class PuzzelClock {
  protected readonly round = inject(PuzzelRound);
}
