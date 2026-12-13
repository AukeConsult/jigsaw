import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { ShareButton } from '../../../app/jigsaw/share-button/share-button';
import { ShareKeyService } from '../../../app/jigsaw/share-keys';
import { JigsawSpec } from '../../../app/models/shared/jigsaw-settings';
import { JigsawSummary } from '../../../app/models/shared/jigsaw-search';
import { SharePage } from '../../../app/models/shared/share-page';

/**
 * **Sending a picture to somebody** (`app-share-button` with the address of the picture): anybody sends a public one, as it is. A private one is sent by its owner only, with the key in the link: whoever gets it can see
 * and play it (a link cannot be stopped: the picture is made hidden or deleted). A hidden picture and a picture of a hidden package are not sent (nothing is shown), and **an account without a name shares nothing: its Share asks it to make an account first**. A picture of a package is sent by whoever has the package (buying it gives the right), with its key like a private one: the link shows it to anybody, and whoever holds the key plays it without the package.
 * **What is sent is the link of the preview** (`/s/<picture>`, `SharePage`): where it is posted, the picture, its name and a few words are shown, in the sender's language, and a press leads to the welcome page of the picture (`/play/pictureview/<picture>`).
 */
@Component({
  selector: 'play-share-picture',
  imports: [TranslocoDirective, ShareButton],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block text-center' },
  template: `
    <ng-container *transloco="let t">
      @if (asks() || link()) {
        <!-- on a picture: in its upper right corner (of the frame round it, which the page positions) -->
        <div [class]="onPicture() && !iconOnly() ? 'position-absolute top-0 end-0 m-2' : ''">
          <app-share-button [url]="link() ?? ''" [subject]="id()" [name]="sent().title" [words]="sent().text" [onPicture]="onPicture()" [iconOnly]="iconOnly()" [needsAccount]="asks()" />
        </div>
      }
    </ng-container>
  `,
})
export class SharePicture {
  readonly jigsaw = input.required<JigsawSpec | (JigsawSummary & Pick<JigsawSpec, 'noShare'>)>();
  /** the Share button is stamped on the picture the page shows it in */
  readonly onPicture = input(false);
  /** only the small icon, in a corner the place gives it (a tile) */
  readonly iconOnly = input(false);
  /** it is shared from the feed of its account: the link leads to the picture under that account (`SharePage.feedLink`) */
  readonly fromFeed = input(false);

  private readonly users = inject(JigsawUserService);
  private readonly keys = inject(ShareKeyService);
  private readonly language = inject(LanguageService).lang;

  protected readonly isPrivate = computed(() => this.jigsaw().visibility === 'owner');
  /** a private picture, or one of a package, is sent with its key: whoever holds it opens the picture and plays it (a package is not needed then) */
  private readonly keyed = computed(() => this.isPrivate() || !!this.jigsaw().packageId);
  /** the key of a private picture of one's own (read when the page opens, so pressing Share opens the device's dialog at once) */
  private readonly key = signal<string | null>(null);

  /** the name and the invitation that go with the link, in the sender's language */
  protected readonly sent = computed(() => SharePage.of(this.jigsaw(), this.language()));

  /** an account without a name is shown Share all the same: it asks to make an account (what may be shared is not hidden from somebody who could share it after that) */
  protected readonly asks = computed(() => !this.jigsaw().noShare && this.users.anonymous());

  /** what is sent (null: this person has nothing to send of this picture) */
  protected readonly link = computed(() => {
    const jigsaw = this.jigsaw();
    if (jigsaw.noShare || this.users.anonymous()) return null; // (the server says it: a hidden picture, or one of a hidden package; an account without a name shares nothing, `asks`)
    const to = (key?: string) => SharePage.link(window.location.origin, jigsaw.id, key);
    if (!this.keyed()) return this.fromFeed() ? SharePage.feedLink(window.location.origin, jigsaw.id) : to();
    const key = this.key();
    return key ? to(key) : null;
  });

  /** the picture and whether it is a private picture of one's own: these two only (a save that changes the name makes a new `jigsaw`, which must not make the Share button go away and fetch the key again) */
  protected readonly id = computed(() => this.jigsaw().id);
  private readonly ownPrivate = computed(() => {
    const jigsaw = this.jigsaw();
    const me = this.users.acting()?.id;
    return (!!jigsaw.packageId || (jigsaw.visibility === 'owner' && jigsaw.ownerUid === me)) && !!me && !this.users.anonymous(); // (the server gives the key of a package to who has it, and to nobody else)
  });

  constructor() {
    effect(() => {
      const [id, own] = [this.id(), this.ownPrivate()];
      untracked(() => {
        this.key.set(null);
        if (own) void this.keys.key(id).then((key) => this.key.set(key), () => undefined);
      });
    });
  }
}
