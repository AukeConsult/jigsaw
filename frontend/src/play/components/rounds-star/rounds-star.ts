import { Component, computed, inject, input, resource } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PlaysService } from '../../../app/jigsaw/plays.service';
import { HomeFeed } from '../../../app/models/shared/home-feed';

/**
 * **The star of a picture that has been played in two rounds or more, with their number in the middle** (`HomeFeed.roundsMark`), in the upper left corner of the picture it lies on (the frame round the picture
 * is `position: relative`). It is on the tiles of the home page, which are told the number (`rounds`), and on the picture looked at (the page before the puzzle and the page of a picture), which ask for it
 * (`jigsawId`: `PlaysService.summary`, the same count). `afterStar`: the picture is recommended and has its own star in that corner, so this one comes after it.
 */
@Component({
  selector: 'play-rounds-star',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `
    <ng-container *transloco="let t">
      @if (shown(); as count) {
        <span class="rounds-mark btn btn-overlay position-absolute top-0 start-0 m-1 pe-none" [class.after-star]="afterStar()" role="img" [title]="t('play.roundsPlayed', { count }) || count + ' rounds played'" [attr.aria-label]="t('play.roundsPlayed', { count }) || count + ' rounds played'"><i class="bi bi-star-fill" aria-hidden="true"></i><span class="rounds-count" aria-hidden="true">{{ count }}</span></span>
      }
    </ng-container>
  `,
})
export class RoundsStar {
  private readonly plays = inject(PlaysService);

  /** the number of rounds, when it is known already (a tile of the home page) */
  readonly rounds = input<number>();
  /** the picture to ask for the number of its rounds (the picture looked at) */
  readonly jigsawId = input<string>();
  readonly afterStar = input(false);

  private readonly asked = resource({
    params: () => (this.rounds() === undefined ? this.jigsawId() : undefined),
    loader: async ({ params }) => (await this.plays.summary(params)).rounds,
  });

  /** the number the star shows, or none (too few rounds, not known yet, or not to be read) */
  protected readonly shown = computed(() => {
    const count = this.rounds() ?? (this.asked.hasValue() ? this.asked.value() : undefined);
    return count === undefined ? undefined : HomeFeed.roundsMark(count);
  });
}
