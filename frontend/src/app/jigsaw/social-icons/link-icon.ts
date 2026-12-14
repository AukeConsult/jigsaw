import { Component, computed, input, linkedSignal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SocialLinks } from '../../models/shared/social-links';

/**
 * The icon of one link of an account: a known service has its own, and a web site has **the site's own icon, fetched by our API** (`/jigsaw-users/:id/link-icon`: the visitor's browser asks nothing of the other
 * site), with a globe while the site has none. It is as big as the text round it.
 */
@Component({
  selector: 'app-link-icon',
  host: { class: 'd-inline-block' },
  template: `
    @if (image() && !failed()) {
      <img class="link-favicon" [src]="image()" alt="" (error)="failed.set(true)">
    } @else {
      <i class="bi {{ service().icon }}" aria-hidden="true"></i>
    }
  `,
})
export class LinkIcon {
  /** the account that has the link */
  readonly owner = input.required<string>();
  readonly link = input.required<string>();
  protected readonly service = computed(() => SocialLinks.service(this.link()));
  protected readonly image = computed(() =>
    SocialLinks.isWebSite(this.link()) ? `${environment.jigsawApi}/jigsaw-users/${encodeURIComponent(this.owner())}/link-icon?link=${encodeURIComponent(this.link())}` : '',
  );
  /** the picture could not be read: tried again for another one */
  protected readonly failed = linkedSignal(() => this.image() === '');
}
