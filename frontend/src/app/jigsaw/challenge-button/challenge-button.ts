import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../core/language.service';
import { SharePage } from '../../models/shared/share-page';
import { JigsawUserService } from '../jigsaw-user.service';
import { JigsawService } from '../jigsaw.service';
import { ShareButton } from '../share-button/share-button';
import { ShareKeyService } from '../share-keys';

/**
 * **Challenge**, on every round of one's own that is shown: it shares an invitation with that round. **What is sent is the link of the preview**, `/s/<jigsaw id>/challenge/<round id>` (`SharePage`; a round is kept under its
 * jigsaw, so both are named): where it is posted, the picture, its name and an invitation are shown, in the sender's language, and a press leads to `/play/challenge/<jigsaw id>/<round id>`, which shows the round to whoever
 * may look at it. **On a private picture of one's own the link carries its key**, as Share does: whoever gets it sees the picture and can play it (hidden pictures and pictures of a package have no key). The key is asked
 * for only when the button is about to be pressed, so a list of rounds asks for nothing. **An account without a name shares nothing: it has no Challenge.** **Playing a challenge is not built** (see `TODO.md`).
 */
@Component({
  selector: 'app-challenge-button',
  imports: [TranslocoDirective, ShareButton],
  providers: [provideTranslocoScope('jigsawPage')],
  host: { '(pointerdown)': 'prepare()', '(focusin)': 'prepare()' }, // asked for as the finger or the keyboard reaches the button, so it is mostly there at the press
  template: `@if (!users.anonymous()) {
    <app-share-button *transloco="let t" [address]="address" [name]="title()" [words]="words()" [label]="t('jigsawPage.challenge') || 'Challenge'" icon="bi-trophy"
                      [asLink]="asLink()" [onPicture]="onPicture()" [iconOnly]="onPicture()" />
  }`,
})
export class ChallengeButton {
  private readonly language = inject(LanguageService).lang;
  private readonly jigsaws = inject(JigsawService);
  protected readonly users = inject(JigsawUserService);
  private readonly keys = inject(ShareKeyService);

  readonly jigsawId = input.required<string>();
  readonly playId = input.required<string>();
  readonly asLink = input(false);
  /** it lies on a picture: only the icon */
  readonly onPicture = input(false);

  /** what is shared is called a challenge, and the invitation goes with the link: both in the sender's language */
  protected readonly title = computed(() => SharePage.challengeTitle(this.language()));
  protected readonly words = computed(() => SharePage.words(this.language()).challenge);

  /** the key of the link, once asked for (nothing: this picture has none to send) */
  private asked: Promise<string | undefined> | null = null;

  protected prepare(): Promise<string | undefined> {
    return (this.asked ??= this.readKey().catch(() => {
      this.asked = null; // not reached: asked again at the next press
      return undefined;
    }));
  }

  /** a key is sent only of a private picture of one's own: a public one needs none (and would stay open to the link if it were made private) */
  private async readKey(): Promise<string | undefined> {
    const jigsaw = await this.jigsaws.get(this.jigsawId());
    const own = jigsaw?.visibility === 'owner' && !jigsaw.packageId && jigsaw.ownerUid === this.users.acting()?.id;
    return own ? this.keys.key(jigsaw.id) : undefined;
  }

  protected readonly address = async (): Promise<string> => SharePage.challengeLink(window.location.origin, this.jigsawId(), this.playId(), await this.prepare());
}
