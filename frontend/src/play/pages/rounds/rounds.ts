import { Component } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BackLink } from '../../../app/back-link/back-link';
import { RoundsLists } from '../../components/rounds/rounds';
import { ROUNDS_SCOPE } from '../../components/rounds/rounds-scope';

/**
 * The page of the route `/play/rounds`: **everybody's public rounds**, in the component of the lists of rounds with the scope `public` (`play-rounds`, the same as My rounds is made of): public rounds on public pictures only, the user's own public
 * ones among them, never a private one. The page only frames it: Back, the heading and the menu (`roundsMenu`).
 */
@Component({
  selector: 'play-rounds-page',
  imports: [TranslocoDirective, BackLink, RoundsLists],
  providers: [provideTranslocoScope('play'), { provide: ROUNDS_SCOPE, useValue: 'public' }],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin page-max" *transloco="let t">
    <app-back-link class="mb-2" />
    <h1 class="page-title">{{ t('play.allRounds') || 'Rounds' }}</h1>
    <play-rounds />
  </main>`,
})
export class PlayRounds {}
