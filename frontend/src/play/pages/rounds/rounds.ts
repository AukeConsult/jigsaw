import { Component } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { RoundsLists } from '../../components/rounds/rounds';
import { ROUNDS_SCOPE } from '../../components/rounds/rounds-scope';

/**
 * The page of the route `/play/rounds`: **everybody's public rounds**, in the component of the lists of rounds with the scope `public` (`play-rounds`, the same as My rounds is made of): public rounds on public pictures only, the user's own public
 * ones among them, never a private one. The page only frames it: Back and the menu (`roundsMenu`).
 */
@Component({
  selector: 'play-rounds-page',
  imports: [TranslocoDirective, RoundsLists],
  providers: [provideTranslocoScope('play'), { provide: ROUNDS_SCOPE, useValue: 'public' }],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin page-max" *transloco="let t">
    <play-rounds />
  </main>`,
})
export class PlayRounds {}
