import { AccountLimits } from '../../../app/models/shared/account-limits';
import { Location } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BrowserNotice } from '../../../app/jigsaw/browser-notice/browser-notice';
import { ArrivingPicture } from '../../../app/core/arriving-picture';
import { PageInfo } from '../../../app/core/page-info';
import { LanguageService } from '../../../app/core/language.service';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { keepShareKey } from '../../../app/jigsaw/share-keys';
import { AuthService } from '../../../app/logons/auth.service';
import { JigsawSpec } from '../../../app/models/shared/jigsaw-settings';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { AccountBanner } from '../../components/account-banner/account-banner';
import { SharePage } from '../../../app/models/shared/share-page';
import { PictureRounds } from '../../components/picture-rounds/picture-rounds';
import { RoundsStar } from '../../components/rounds-star/rounds-star';
import { goBack } from '../../go-back';

/**
 * The page of the route `/play/pictureview/:id`, **where a posted link to a picture leads**: a welcome for somebody who may never have seen the app. It shows the picture, its name and description and the invitation of the
 * link, with **one button, to the page before the puzzle** (`/play/round/:id`), and a small one at the bottom, Show home page. It has **no menu** (`nullMenu`), no Back and nothing else on purpose. The key of a private picture comes
 * after `#`, is kept on the device and taken out of the address. A picture the person may not see, and one that is never shared (`noShare`), is not shown.
 *
 * **A picture shared from the feed of an account, `/play/<alias>/picturesview/:id`** (the route says `feed`), is this welcome with the banner of that account on top, which says the picture is from its feed and leads there (`/play/<alias>/list`). There is no Show home page under it: the banner leads on. When the picture is not that account's, the banner is left out and the way home is there.
 *
 * **The same page shows a picture inside the app, `/play/picture/:id`** (the route says `rounds`): where a press on a round in a list of rounds leads. It has a menu and Back, Cancel beside the button (back to where one came from), the rounds played of the picture
 * (`play-picture-rounds`) under the button, and neither the invitation nor the way home of the welcome. There also one's own hidden picture is shown.
 */
@Component({
  selector: 'play-picture-view',
  imports: [RouterLink, TranslocoDirective, ArrivingPicture, PictureRounds, RoundsStar, BrowserNotice, AccountBanner],
  providers: [provideTranslocoScope('jigsawPlay', 'jigsawUser', 'jigsawList', 'jigsawPage')],
  host: { class: 'd-block' },
  templateUrl: './picture-view.html',
})
export class PlayPictureView implements OnInit {
  private readonly jigsaws = inject(JigsawService);
  private readonly users = inject(JigsawUserService);
  private readonly auth = inject(AuthService);
  private readonly images = inject(JigsawImageService);
  private readonly texts = inject(JigsawWords);
  private readonly language = inject(LanguageService).lang;
  private readonly router = inject(Router);
  private readonly address = inject(ActivatedRoute).snapshot;
  protected readonly id = this.address.paramMap.get('id') ?? '';
  /** where a posted link leads; else the picture and its rounds inside the app */
  protected readonly welcome = !this.address.data['rounds'];
  /** the account whose feed it was shared from, when the picture is its own */
  protected readonly feedOf = signal<JigsawUserSpec | null>(null);

  protected readonly state = signal<'reading' | 'shown' | 'missing'>('reading');
  protected readonly jigsaw = signal<JigsawSpec | null>(null);
  /** the name and description in the reader's language */
  protected readonly words = computed(() => (this.jigsaw() ? this.texts.of(this.jigsaw()!) : null));
  protected readonly pictureUrl = computed(() => (this.jigsaw() ? this.images.url(this.jigsaw()!) : ''));
  /** the picture could not be read (a jigsaw can be made without one) */
  protected readonly noPicture = signal(false);
  protected readonly invite = computed(() => SharePage.words(this.language()).invite);

  private readonly location = inject(Location);
  private readonly info = inject(PageInfo);
  /** the page is told to a search engine by the name and the description of its picture (in the reader's language) */
  private readonly titled = effect(() => {
    const words = this.words();
    if (words) this.info.about(words.name, words.description);
  });

  protected back(): void {
    goBack(this.location, this.router);
  }

  async ngOnInit(): Promise<void> {
    if (this.welcome && keepShareKey(this.id, this.address.fragment)) await this.router.navigate(['/play/pictureview', this.id], { replaceUrl: true });
    await this.users.load(); // who asks is known first: what may be seen depends on it
    await this.auth.ready;
    const jigsaw = await this.jigsaws.get(this.id).catch(() => null);
    if (!jigsaw || (this.welcome && jigsaw.noShare)) return this.state.set('missing'); // (nothing hidden is shown through a link)
    if (this.address.data['feed']) {
      const owner = await this.users.lookup(this.address.paramMap.get('alias') ?? '').catch(() => null);
      if (owner?.username && owner.id === jigsaw.ownerUid && AccountLimits.hasFeed(owner)) this.feedOf.set(owner);
    }
    this.jigsaw.set(jigsaw);
    this.state.set('shown');
  }
}
