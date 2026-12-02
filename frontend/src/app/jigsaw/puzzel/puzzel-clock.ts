import { Component, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PuzzelRound } from './puzzel-round';

/**
 * **The running time of a timed round, at the top of the screen over the puzzle** (the same time as in the details of the round: it stands still when the round is finished or only looked at). **It is not part of the board**: the page
 * puts it over the board, centred at the very top (`.puzzle-clock` in `styles.scss`), in a layer of its own over the working area and so over the pieces (`--app-z-clock`, under every panel and menu), and it never takes a press
 * (`pe-none`). **Its text is the normal text size of the app** (the basic size, so it follows the player's choice of text size; a badge is smaller), so nothing of how a piece is moved is changed by it.
 */
@Component({
  selector: 'app-puzzel-clock',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawShell')],
  host: { class: 'd-block pe-none' },
  template: `
    @if (round.item()?.timed !== false) {
      <div class="clock-text text-body text-nowrap pt-1" role="timer" *transloco="let t">
        <i class="bi bi-stopwatch me-1" aria-hidden="true"></i><span class="visually-hidden">{{ t('jigsawShell.timePlayed') || 'Time played' }}: </span><span class="font-monospace">{{ round.clock() }}</span>
      </div>
    }
  `,
})
export class PuzzelClock {
  protected readonly round = inject(PuzzelRound);
}
