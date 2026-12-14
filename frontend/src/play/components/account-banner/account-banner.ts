import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OWNER_HAS_NOTHING, OwnerHas } from '../../owner-pages';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AccountAvatar } from '../../../app/jigsaw/account-avatar/account-avatar';
import { ShareButton } from '../../../app/jigsaw/share-button/share-button';
import { FollowButton } from '../../../app/jigsaw/follow-button/follow-button';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { SharePage } from '../../../app/models/shared/share-page';
import { SocialIcons } from '../../../app/jigsaw/social-icons/social-icons';
import { UserLevels } from '../../../app/models/shared/user-level';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';
import { PICTURES_ICON } from '../../../app/jigsaw/picture-icon';
import { ROUND_ICON } from '../../../app/jigsaw/round-icon';

/**
 * The banner of an account, on the top of a page, under the menu: its picture (a person icon when it has none), its name, and the Share button, which shares the link to its own page (`SharePage.accountLink`: by the id, so a changed alias does not
 * break it). **Its links are icons in its upper right corner, wherever the banner is** (`app-social-icons`). **On the account's own pages (`/play/<alias>/…`) it has what the account wrote about itself and short links to its other pages, those with something on them; on the user's own pages (`/play/mine/…`, `mine`) it has instead the ways to what others see of them, and under them the short address `/play/<alias>`** (it stops working when the alias is changed; Share does not). Over a picture or a package shared from its feed (`feed`) it says so and leads to the rest of the feed, with no Share of the account there. Anybody but the account itself can Follow it (`app-follow-button`). All it shows, anybody may see already.
 */
@Component({
  selector: 'play-account-banner',
  imports: [RouterLink, TranslocoDirective, AccountAvatar, ShareButton, FollowButton, AccountLink, SocialIcons],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    <header class="account-banner d-flex align-items-center gap-2 gap-sm-3 rounded-4 m-2 mx-sm-3 px-2 px-sm-3 py-2" data-tip="account-banner" *transloco="let t">
      <app-account-avatar [id]="account().id" [at]="account().pictureAt" size="lg" />
      <div class="col text-break">
        <h2 class="page-title mb-1"><app-account-link [alias]="account().username" [name]="account().name || account().username" linkClass="text-reset" /></h2>
        @if (feed()) {
          @let name = account().name || account().username;
          <p class="mb-0">{{ feed() === 'package' ? (t('play.owner.fromPackage', { name: name }) || 'A whole package of pictures!') : (t('play.owner.from', { name: name }) || 'Here is a lovely picture!') }}</p>
          <a [routerLink]="['/play', account().username, 'list']">{{ t('play.owner.seeFeed', { name: account().name || account().username }) || 'See all the pictures' }}</a>
        } @else if (mine() && (has().pictures || has().packages || has().games)) {
          <nav class="d-flex flex-wrap align-items-center column-gap-3" [attr.aria-label]="t('play.owner.yours') || 'Your public pages:'">
            <span class="text-body-secondary">{{ t('play.owner.yours') || 'Your public pages:' }}</span>
            @if (has().pictures) {
              <a [routerLink]="['/play', account().username, 'list']">{{ t('play.pictures') || 'Pictures' }}</a>
            }
            @if (publisher() && has().packages) {
              <a [routerLink]="['/play', account().username, 'packages']">{{ t('play.allPackages') || 'Packages' }}</a>
            }
            @if (has().games) {
              <a [routerLink]="['/play', account().username, 'rounds']">{{ t('play.allRounds') || 'Games' }}</a>
            }
          </nav>
          <!-- the short address of the account, to read out or write down: /play/ and the alias, which goes to its pictures -->
          <p class="tiny mb-0"><span class="text-body-secondary me-2">{{ t('play.owner.address') || 'Give others this address to show them your pictures:' }}</span><a [routerLink]="['/play', account().username]">{{ address() }}</a></p>
        } @else if (!mine()) {
          @if (account().bio) {
            <p class="mb-0">{{ account().bio }}</p>
          }
          <!-- short links to the account's other pages, those with something on them -->
          @if (others(); as to) {
            <nav class="d-flex flex-wrap column-gap-3">
              @if (to.pictures) {
                <a [routerLink]="['/play', account().username, 'list']"><i class="bi {{ picturesIcon }}" aria-hidden="true"></i> {{ t('play.pictures') || 'Pictures' }}</a>
              }
              @if (to.packages) {
                <a [routerLink]="['/play', account().username, 'packages']"><i class="bi bi-box-seam" aria-hidden="true"></i> {{ t('play.allPackages') || 'Packages' }}</a>
              }
              @if (to.games) {
                <a [routerLink]="['/play', account().username, 'rounds']"><i class="bi {{ roundIcon }}" aria-hidden="true"></i> {{ t('play.allRounds') || 'Games' }}</a>
              }
            </nav>
          }
        }
      </div>
      <!-- the right side: the links, and right under them Follow the account (not on one's own) and Share (not over what was shared from the feed) -->
      <div class="d-flex flex-column align-items-end">
        <app-social-icons class="social-corner" [owner]="account().id" [links]="account().links" />
        <div class="d-flex flex-column flex-sm-row align-items-end align-items-sm-center gap-1 gap-sm-2">
          @if (!mine()) {
            <app-follow-button kind="account" [targetId]="account().id" />
          }
          @if (!feed()) {
            <app-share-button [url]="link()" [subject]="account().id" [name]="account().name || account().username" />
          }
        </div>
      </div>
    </header>
  `,
})
export class AccountBanner {
  readonly account = input.required<JigsawUserSpec>();
  /** it is over the user's own pages: the ways to what others see, in place of what the account wrote */
  readonly mine = input(false);
  /** it is over a picture or a package shared from the account's feed */
  readonly feed = input<'' | 'picture' | 'package'>('');
  /** which of the account's pages have something on them (the others have no link) */
  readonly has = input<OwnerHas>(OWNER_HAS_NOTHING);
  /** which of the account's own pages it is over: it links to the others */
  readonly page = input<'' | 'list' | 'packages' | 'rounds'>('');
  protected readonly others = computed(() => {
    const { pictures, packages, games } = this.has();
    const open = this.page();
    const to = { pictures: pictures && open !== 'list', packages: packages && open !== 'packages', games: games && open !== 'rounds' };
    return open && (to.pictures || to.packages || to.games) ? to : null;
  });
  protected readonly picturesIcon = PICTURES_ICON;
  protected readonly roundIcon = ROUND_ICON;
  /** only a publisher or an admin makes packages: nobody else has a way to a page of them */
  protected readonly publisher = computed(() => UserLevels.mayPublish(UserLevels.of(this.account())));
  protected readonly link = computed(() => SharePage.accountLink(window.location.origin, this.account().id));
  /** as it is read: the alias as it is written, but for what would cut an address off (a space, `#`, `?`, `%`) */
  protected readonly address = computed(() => `${window.location.host}/play/${this.account().username.replace(/[\s#?%]/g, (c) => encodeURIComponent(c))}`);
}
