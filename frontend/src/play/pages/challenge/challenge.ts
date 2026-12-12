import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BrowserNotice } from '../../../app/jigsaw/browser-notice/browser-notice';
import { ChallengeView } from '../../components/challenge-view/challenge-view';
import { cameFromApp } from '../../go-back';

/**
 * The page of the route `/play/challenge/:jigsawId/:playId`, **where the invitation of the Challenge button leads**: a frame round `play-challenge-view` (what is on it, and what it does, is told there), with no menu and no Back, since it is where a visit
 * begins, and Show home page under it. **Led there by a page of the app (Take challenge on a card) it has Cancel, back to that page**: the person stops here and takes the challenge with a press of their own. Opened from the list of challenges in everybody's rounds the same component is in that page instead (`PlayRounds`).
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
  protected readonly cameFromApp = cameFromApp(inject(Location));
}
