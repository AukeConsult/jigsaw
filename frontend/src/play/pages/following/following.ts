import { Component, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AccountAvatar } from '../../../app/jigsaw/account-avatar/account-avatar';
import { FollowButton } from '../../../app/jigsaw/follow-button/follow-button';
import { FollowedShown, FollowsService } from '../../../app/jigsaw/follows.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { PlayCard } from '../../components/play-card/play-card';

/**
 * The page of the route `/play/mine/following`, **Following** of the user menu: the accounts the person follows, each with the way to its pages, and the single pictures, as tiles. **Following** on one of them stops; it
 * stays on the page until the page is read again, so a slip is pressed back. Only what can still be seen is listed. Nobody else is told any of this.
 */
@Component({
  selector: 'play-following',
  imports: [TranslocoDirective, RouterLink, AccountAvatar, FollowButton, PlayCard, TileSizeSwitch],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin" *transloco="let t">
    <h1 class="page-title mb-3"><i class="bi bi-bookmark-check me-2" aria-hidden="true"></i>{{ t('play.following') || 'Following' }}</h1>
    @if (failed()) {
      <p class="alert alert-warning">{{ t('play.follow.failed') || 'This could not be read. Try again.' }}</p>
    } @else if (!found()) {
      <div class="text-center py-4"><span class="spinner-border" role="presentation" aria-hidden="true"></span></div>
    } @else {
      @if (found()!.accounts.length) {
        <section class="mb-4">
          <h2 class="subsection-title">{{ t('play.follow.accounts') || 'Accounts' }}</h2>
          <ul class="list-group">
            @for (account of found()!.accounts; track account.id) {
              <li class="list-group-item d-flex align-items-center gap-3">
                <app-account-avatar [id]="account.id" [at]="account.pictureAt" />
                <a class="col text-break" [routerLink]="['/play', account.username, 'list']">{{ account.name || account.username }}</a>
                <app-follow-button kind="account" [targetId]="account.id" />
              </li>
            }
          </ul>
        </section>
      }
      @if (found()!.pictures.length) {
        <section>
          <h2 class="subsection-title">{{ t('play.follow.pictures') || 'Pictures' }}</h2>
          <div class="d-flex justify-content-end mb-2"><app-tile-size-switch /></div>
          <div class="row tile-grid row-cols-2 row-cols-sm-3 row-cols-lg-4 row-cols-xxl-6 g-2 g-sm-3">
            @for (picture of found()!.pictures; track picture.id) {
              <div class="col"><play-card [jigsaw]="picture" [wholeCard]="true" /></div>
            }
          </div>
        </section>
      }
      @if (!found()!.accounts.length && !found()!.pictures.length) {
        <p class="text-body-secondary text-center py-4 mb-0">{{ t('play.follow.none') || 'You follow nothing yet. Press Follow on a picture, or on the page of an account.' }}</p>
      }
    }
  </main>`,
})
export class PlayFollowing {
  private readonly follows = inject(FollowsService);
  private readonly users = inject(JigsawUserService);

  /** what is followed and can be seen (null: not read yet) */
  protected readonly found = signal<FollowedShown | null>(null);
  protected readonly failed = signal(false);

  constructor() {
    // read when the page is opened, and again when another account plays
    effect(() => {
      const me = this.users.acting()?.id;
      untracked(() => void this.read(me));
    });
  }

  private async read(me: string | undefined): Promise<void> {
    this.failed.set(false);
    this.found.set(null);
    if (!me) return this.found.set({ accounts: [], pictures: [] });
    try {
      const found = await this.follows.shown();
      if (this.users.acting()?.id === me) this.found.set(found);
    } catch {
      this.failed.set(true);
    }
  }
}
