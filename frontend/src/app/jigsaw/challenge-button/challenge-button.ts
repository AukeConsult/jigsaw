import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../core/language.service';
import { SharePage } from '../../models/shared/share-page';
import { JigsawUserService } from '../jigsaw-user.service';
import { ShareButton } from '../share-button/share-button';

/**
 * **Send challenge** (the trophy with an arrow leaving it; **Take challenge**, what another's round has, is the trophy with the arrow coming in; **both always have their words**, also on a picture), on every round of one's own that is shown: it shares an invitation with that round. **What is sent is the link of the preview**, `/s/<jigsaw id>/challenge/<round id>` (`SharePage`; a round is kept under its
 * jigsaw, so both are named): where it is posted, the picture, its name and an invitation are shown, in the sender's language, and a press leads to `/play/challenge/<jigsaw id>/<round id>`. **The id of the round is the
 * right to it**: whoever gets the link sees the round and its picture and can play it, also when both are private (hidden pictures and pictures of a package are not opened so). **An account without a name shares
 * nothing: its Challenge asks it to make an account first** (`needsAccount` of the share button). **The page of the challenge shows the whole challenge (every result, the best first)**.
 */
@Component({
  selector: 'app-challenge-button',
  imports: [TranslocoDirective, ShareButton],
  providers: [provideTranslocoScope('jigsawPage')],
  template: `<app-share-button *transloco="let t" [url]="url()" [subject]="playId()" [name]="title()" [words]="words()" [label]="t('jigsawPage.challengeSend') || 'Send challenge'" icon="bi-trophy challenge-send"
                    [asLink]="asLink()" [look]="onPicture() ? 'btn-worded' : look()" [onPicture]="onPicture()" [needsAccount]="users.anonymous()" />`,
})
export class ChallengeButton {
  private readonly language = inject(LanguageService).lang;
  protected readonly users = inject(JigsawUserService);

  readonly jigsawId = input.required<string>();
  readonly playId = input.required<string>();
  readonly asLink = input(false);
  /** the classes of the button where it has a look of its own (the one button of a row) */
  readonly look = input('');
  /** it lies on a picture */
  readonly onPicture = input(false);

  /** what is shared is called a challenge, and the invitation goes with the link: both in the sender's language */
  protected readonly title = computed(() => SharePage.challengeTitle(this.language()));
  protected readonly words = computed(() => SharePage.words(this.language()).challenge);
  protected readonly url = computed(() => SharePage.challengeLink(window.location.origin, this.jigsawId(), this.playId()));
}
