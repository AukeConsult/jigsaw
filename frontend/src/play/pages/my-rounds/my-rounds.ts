import { Component } from '@angular/core';
import { KeepNotice } from '../../components/keep-notice/keep-notice';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BackLink } from '../../../app/back-link/back-link';
import { RoundsLists } from '../../components/rounds/rounds';
import { ROUNDS_SCOPE } from '../../components/rounds/rounds-scope';

/**
 * The page of the route `/play/mine/rounds`: the rounds the user has played, **all of them, public and private**, and the challenges the user is in, private ones too, in the component of the lists of rounds with the scope `mine` (`play-rounds`, the
 * same as the Rounds page is made of). The page only frames it: Back, the heading and the notice for an account without a name.
 */
@Component({
  selector: 'play-my-rounds',
  imports: [TranslocoDirective, KeepNotice, BackLink, RoundsLists],
  providers: [provideTranslocoScope('play'), { provide: ROUNDS_SCOPE, useValue: 'mine' }],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin page-max" *transloco="let t">
    <app-back-link class="mb-2" />
    <h1 class="page-title">{{ t('play.myRounds') || 'My rounds' }}</h1>
    <play-keep-notice />
    <play-rounds />
  </main>`,
})
export class PlayMyRounds {}
