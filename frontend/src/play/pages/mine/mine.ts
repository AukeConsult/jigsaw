import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { AccountBanner } from '../../components/account-banner/account-banner';
import { AccountLimits } from '../../../app/models/shared/account-limits';
import { OWNER_HAS_NOTHING, OwnerHas, OwnerPages, hasBanner } from '../../owner-pages';

/** The frame of the user's own pages (`/play/mine/…`): over each, for an account with a name and a logon **that has something others see** (`hasBanner`), its banner with its short address. */
@Component({
  selector: 'play-mine',
  imports: [RouterOutlet, AccountBanner],
  host: { class: 'd-block' },
  template: `
    @if (named(); as account) {
      @if (shown()) {
        <play-account-banner [account]="account" [mine]="true" />
      }
    }
    <router-outlet />
  `,
})
export class PlayMine {
  private readonly users = inject(JigsawUserService);
  /** the account that acts, when it has a page of its own: a name and a logon (`AccountLimits.hasFeed`) */
  protected readonly named = computed(() => {
    const user = this.users.acting();
    return user?.username && !user.anonymous && AccountLimits.hasFeed(user) ? user : null;
  });
  /** what of the account others see */
  protected readonly has = signal<OwnerHas>(OWNER_HAS_NOTHING);
  protected readonly shown = computed(() => hasBanner(this.has()));

  constructor() {
    const pages = inject(OwnerPages);
    const id = computed(() => this.named()?.id);
    // asked again as one goes from page to page: a picture may have been added or shown meanwhile
    const moved = toSignal(inject(Router).events.pipe(filter((event) => event instanceof NavigationEnd)));
    let last: string | undefined;
    effect(() => {
      const asked = id();
      moved();
      untracked(() => {
        if (asked !== last) this.has.set(OWNER_HAS_NOTHING); // (another account's answer is not shown for this one)
        last = asked;
        if (asked) void pages.of(asked).then((found) => asked === id() && this.has.set(found));
      });
    });
  }
}
