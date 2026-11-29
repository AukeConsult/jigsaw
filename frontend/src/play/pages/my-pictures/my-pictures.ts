import { Component } from '@angular/core';
import { KeepNotice } from '../../components/keep-notice/keep-notice';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { MyJigsaws } from '../../../app/jigsaw/my-jigsaws/my-jigsaws';
import { BackLink } from '../../../app/back-link/back-link';

/** The page of the route `/play/mine/pictures`: **the pictures the user has made** (the component `app-my-jigsaws`). The user's packages have a page of their own (My packages). */
@Component({
  selector: 'play-my-pictures',
  imports: [TranslocoDirective, MyJigsaws, KeepNotice, BackLink],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin" *transloco="let t">
    <app-back-link class="mb-2" />
    <h1 class="page-title">{{ t('play.myPictures') || 'My pictures' }}</h1>
    <play-keep-notice />
    <app-my-jigsaws />
  </main>`,
})
export class PlayMyPictures {}
