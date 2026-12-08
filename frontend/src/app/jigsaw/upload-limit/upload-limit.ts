import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AccountLimits, UNVERIFIED_PICTURES_MAX } from '../../models/shared/account-limits';
import { UserLevels } from '../../models/shared/user-level';
import { AccountLicense } from '../../payments/account-license';
import { LicenseHint } from '../../payments/license-hint/license-hint';
import { JigsawService } from '../jigsaw.service';
import { JigsawUserService } from '../jigsaw-user.service';

/**
 * Over the Save button of a new picture or jigsaw: **what an account that is not verified has left of its uploaded pictures** (`AccountLimits`), with the way to verify the account; when it is full it says so and `full` is
 * true, so the form does not offer to save. A **verified user who is no publisher** is told the same of the pictures that are not public (more of them with the full license, and the way to it when full). Nothing for a publisher or an admin. The API refuses by itself: this only says why before the person tries. Used by the form of a picture (`play-picture-form`).
 */
@Component({
  selector: 'app-upload-limit',
  imports: [RouterLink, TranslocoDirective, LicenseHint],
  providers: [provideTranslocoScope('jigsawNew')],
  host: { class: 'd-block' },
  template: `
    <ng-container *transloco="let t">
      @if (visitor()) {
        <!-- before the first picture of somebody who has not given a name: what happens to it -->
        <div class="alert alert-info py-2 small text-center" role="status">
          {{ t('jigsawNew.visitorNote') || 'Your picture is stored with us so you can play it. Until you give your name it is only for this browser: it is removed after 30 days without use, and lost if you clear your browser data.' }}
          <!-- (in a tab of its own: leaving this page would lose the picture that is chosen) -->
          <a class="alert-link ms-1" routerLink="/play/info/terms" target="_blank">{{ t('jigsawNew.terms') || 'Terms of use' }}</a>
        </div>
      }
      @if (shown()) {
        <div class="alert py-2 small text-center" [class.alert-warning]="full()" [class.alert-info]="!full()" role="status">
          @if (privateOnly()) {
            @if (full()) {
              {{ t('jigsawNew.privateFull', { max: max() }) || 'You have ' + max() + ' pictures that are not public, the most you can have. Delete one to add another.' }}
              <!-- (in a tab of its own: leaving this page would lose the picture that is chosen) -->
              <app-license-hint what="private" [newTab]="true" />
            } @else {
              {{ t('jigsawNew.privateCount', { count: count(), max: max() }) || count() + ' of ' + max() + ' private pictures used.' }}
            }
          } @else {
            @if (full()) {
              {{ t('jigsawNew.limitFull', { max: max() }) || 'You have ' + max() + ' pictures, the most an account that is open to everyone can have. Lock it with user name and password, or delete a picture.' }}
            } @else {
              {{ t('jigsawNew.limitCount', { count: count(), max: max() }) || count() + ' of ' + max() + ' pictures used.' }}
            }
            <a class="alert-link ms-1" routerLink="/play/account" [queryParams]="{ next: router.url, lock: 1 }">{{ t('jigsawNew.limitVerify') || 'Lock this account with user name and password' }}</a>
          }
        </div>
      }
    </ng-container>
  `,
})
export class UploadLimit {
  /** (its url is where locking the account comes back to) */
  protected readonly router = inject(Router);
  private readonly users = inject(JigsawUserService);
  /** somebody who has not given a name is about to add, or has added, a picture */
  protected readonly visitor = computed(() => this.adding() && (this.users.anonymous() || (!this.users.user() && this.users.mayBecomeAnonymous())));
  private readonly jigsaws = inject(JigsawService);
  /** a new picture is being made (a change of one that is there adds none) */
  readonly adding = input(true);
  /** the limit is the one on pictures that are not public (a verified user), not the one of an account that is not verified */
  protected readonly privateOnly = computed(() => !!this.users.acting() && AccountLimits.verified(this.users.acting()));
  private readonly license = inject(AccountLicense);
  protected readonly max = computed(() => (this.privateOnly() ? AccountLimits.privateMax(this.license.licensed()) : UNVERIFIED_PICTURES_MAX));
  /** how many uploaded pictures the account has (null: not read, or the account has no limit) */
  protected readonly count = signal<number | null>(null);
  /** the account that has a limit: one that plays and is no admin; of the verified ones, those who are no publisher */
  private readonly limited = computed(() => {
    const me = this.users.acting();
    return me && !this.users.isAdmin() && !(AccountLimits.verified(me) && UserLevels.mayPublish(this.users.level())) ? me.id : null;
  });
  /** (the limit of a verified account hangs on its license: nothing is said before that is read) */
  protected readonly shown = computed(() => this.adding() && !!this.limited() && this.count() !== null && (!this.privateOnly() || !!this.license.offer()));
  /** no more picture can be added */
  readonly full = computed(() => this.shown() && this.count()! >= this.max());

  constructor() {
    effect(() => {
      const id = this.limited();
      untracked(() => {
        this.count.set(null);
        if (id && this.privateOnly()) void this.license.refresh();
        if (id) void this.jigsaws.mineSearch(id, { sort: 'new', limit: 1, page: 1 }).then((found) => this.count.set(this.privateOnly() ? found.counts.owner + found.counts.hidden : found.counts.all), () => this.count.set(null));
      });
    });
  }
}
