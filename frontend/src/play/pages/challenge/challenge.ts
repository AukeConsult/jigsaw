import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BrowserNotice } from '../../../app/jigsaw/browser-notice/browser-notice';
import { ChallengeView } from '../../components/challenge-view/challenge-view';
import { goBack } from '../../go-back';

/**
 * The page of a challenge, a frame round `play-challenge-view` (what is on it, and what it does, is told there), **with two addresses, as a picture has**: `/play/challengeview/:jigsawId/:playId` is **where the invitation of the Challenge
 * button leads** (`outside`): where a visit begins, so no menu and no Back, and Show home page under it. `/play/challenge/:jigsawId/:playId` is the same page **inside the app** (Take challenge on a card): it has the main menu, with Back, Cancel
 * under the button (back to where one came from) and no Show home page. Opened from the list of challenges in everybody's rounds the same component is in that page instead (`PlayRounds`).
 */
@Component({
  selector: 'play-challenge',
  imports: [RouterLink, TranslocoDirective, ChallengeView, BrowserNotice],
  providers: [provideTranslocoScope('jigsawList')],
  host: { class: 'd-block' },
  templateUrl: './challenge.html',
})
export class PlayChallenge {
  private readonly address = inject(ActivatedRoute).snapshot;
  protected readonly jigsawId = this.address.paramMap.get('jigsawId') ?? '';
  protected readonly playId = this.address.paramMap.get('playId') ?? '';
  /** a shared link led here: the page has no menu */
  protected readonly outside = !!this.address.data['outside'];
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  protected back(): void {
    goBack(this.location, this.router);
  }
}
