import { Component, computed, effect, inject, input, model, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AccountLicense } from '../../payments/account-license';
import { LicenseHint } from '../../payments/license-hint/license-hint';
import { JigsawUserService } from '../jigsaw-user.service';

/** Who sees a jigsaw: public, private or hidden, as a row of pills (the form of a picture and the form of a tile use it). Private and hidden need an owner. */
@Component({
  selector: 'app-visibility-choice',
  imports: [TranslocoDirective, LicenseHint],
  providers: [provideTranslocoScope('jigsawNew')],
  templateUrl: './visibility-choice.html',
})
export class VisibilityChoice {
  readonly visibility = model.required<'everyone' | 'owner' | 'hidden'>();
  /** the jigsaw has an owner (without one only Public can be chosen) */
  readonly ownerKnown = input(false);
  /** the license page opens beside this one (`app-license-hint`) */
  readonly newTab = input(false);
  private readonly users = inject(JigsawUserService);
  private readonly license = inject(AccountLicense);
  /** somebody who is no publisher chooses for a jigsaw that is not public: what the license says of that is under the choices */
  protected readonly byLicense = computed(() => !this.users.mayPublish() && this.visibility() !== 'everyone');
  /** Public is for a publisher or an admin, and for a license whose turn of the day is free; a jigsaw that is public already may stay so, and then Public is the choice that is made (`UserLevels.publishes`) */
  protected readonly publicLocked = computed(() => this.byLicense() && !this.license.mayPublish());

  constructor() {
    // read again with every other choice: after Public was saved the turn of the day is used
    effect(() => {
      this.visibility();
      this.users.acting();
      untracked(() => {
        if (!this.users.mayPublish()) void this.license.refresh();
      });
    });
  }
}
