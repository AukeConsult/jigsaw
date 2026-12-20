import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AccountAvatar } from '../../../app/jigsaw/account-avatar/account-avatar';
import { ShareButton } from '../../../app/jigsaw/share-button/share-button';
import { FollowButton } from '../../../app/jigsaw/follow-button/follow-button';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { SharePage } from '../../../app/models/shared/share-page';
import { SocialIcons } from '../../../app/jigsaw/social-icons/social-icons';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';

/**
 * The banner of an account, on the top of a page, under the menu: its picture (a person icon when it has none), its name, and the Share button, which shares the link to its own page (`SharePage.accountLink`: by the id, so a changed alias does not
 * break it). **Its links are icons in its upper right corner, wherever the banner is** (`app-social-icons`). **On the account's own pages (`/play/<alias>/…`) it has what the account wrote about itself; on the user's own pages (`/play/mine/…`, `mine`) it has instead the short address `/play/<alias>`** (it stops working when the alias is changed; Share does not). **It has no links to the account's other pages**: the menu and the box above the feed are the ways to them. Over a picture or a package shared from its feed (`feed`) it says so and leads to the rest of the feed, with no Share of the account there. Anybody but the account itself can Follow it (`app-follow-button`); the account itself has, on its own home page (not over `/play/mine`, where it is already), **Edit my account** there instead (to `/play/mine`, the same as My page, decided 2026-12-20). All it shows, anybody may see already.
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
        } @else if (mine()) {
          <!-- the short address of the account, to read out or write down: /play/ and the alias, which goes to its pictures -->
          <p class="tiny mb-0"><span class="text-body-secondary me-2">{{ t('play.owner.address') || 'Give others this address to show them your pictures:' }}</span><a [routerLink]="['/play', account().username]">{{ address() }}</a></p>
        } @else if (account().bio) {
          <p class="mb-0">{{ account().bio }}</p>
        }
      </div>
      <!-- the right side: the links, and right under them Follow the account (not on one's own) and Share (not over what was shared from the feed) -->
      <div class="d-flex flex-column align-items-end">
        <app-social-icons class="social-corner" [owner]="account().id" [links]="account().links" />
        <div class="d-flex flex-column flex-sm-row align-items-end align-items-sm-center gap-1 gap-sm-2">
          @if (own() && !feed() && !mine()) {
            <!-- the account that plays looks at its own home page (not over its own pages: it is there already): the way to its own pages (the same as My page) -->
            <a class="btn btn-link" routerLink="/play/mine"><i class="bi bi-pencil" aria-hidden="true"></i> {{ t('play.owner.editAccount') || 'Edit my account' }}</a>
          } @else if (!mine()) {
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
  /** it is over the user's own pages: the short address, in place of what the account wrote */
  readonly mine = input(false);
  /** it is over a picture or a package shared from the account's feed */
  readonly feed = input<'' | 'picture' | 'package'>('');
  private readonly users = inject(JigsawUserService);
  /** the account that plays is the one this banner is of */
  protected readonly own = computed(() => this.users.acting()?.id === this.account().id);
  protected readonly link = computed(() => SharePage.accountLink(window.location.origin, this.account().id));
  /** as it is read: the alias as it is written, but for what would cut an address off (a space, `#`, `?`, `%`) */
  protected readonly address = computed(() => `${window.location.host}/play/${this.account().username.replace(/[\s#?%]/g, (c) => encodeURIComponent(c))}`);
}
