import { Component, computed, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { SocialLinks } from '../../models/shared/social-links';
import { LinkIcon } from './link-icon';

/**
 * The links of an account as icons, each opening in a new tab: in every frame that says who the account is (the card of who plays on the account page, and the banner of the account). Nothing when it has none. The
 * links are what others wrote, so they are marked as such for search engines (`nofollow ugc`).
 */
@Component({
  selector: 'app-social-icons',
  imports: [TranslocoDirective, LinkIcon],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    @if (icons().length) {
      <nav class="d-flex flex-wrap justify-content-end gap-2 lh-1 mb-1" *transloco="let t" [attr.aria-label]="t('play.owner.links') || 'Links'">
        @for (icon of icons(); track icon.address) {
          <a class="text-reset px-1 icon-md" [href]="icon.address" target="_blank" rel="noopener noreferrer nofollow ugc" [title]="icon.name" [attr.aria-label]="icon.name"><app-link-icon [owner]="owner()" [link]="icon.address" /></a>
        }
      </nav>
    }
  `,
})
export class SocialIcons {
  /** the account that has the links */
  readonly owner = input.required<string>();
  readonly links = input<readonly string[] | undefined>([]);
  protected readonly icons = computed(() => (this.links() ?? []).map((address) => ({ address, ...SocialLinks.service(address) })));
}
