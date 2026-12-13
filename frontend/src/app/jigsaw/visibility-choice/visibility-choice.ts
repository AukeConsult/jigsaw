import { Component, computed, inject, input, model } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AccountLimits } from '../../models/shared/account-limits';
import { JigsawVisibility } from '../../models/shared/jigsaw-settings';
import { JigsawUserService } from '../jigsaw-user.service';

/**
 * Who sees a jigsaw: public, owner public, private or hidden, as a row of pills (the form of a picture and the form of a tile use it). Private and hidden need an owner. **Public is the front page and an
 * admin's to give and to take back** (its owner sees that it is there, and no other choice); **owner public is for an account with a sign-in**: without one it says where to get it (`UserLevels.visibilityError`).
 */
@Component({
  selector: 'app-visibility-choice',
  imports: [TranslocoDirective, RouterLink],
  providers: [provideTranslocoScope('jigsawNew')],
  templateUrl: './visibility-choice.html',
})
export class VisibilityChoice {
  readonly visibility = model.required<JigsawVisibility>();
  /** the jigsaw has an owner (without one only what is public can be chosen) */
  readonly ownerKnown = input(false);
  /** owner public is a choice (a picture and a package have it; information and offers do not) */
  readonly ownerPublic = input(true);
  /** signing in opens beside this page, which would lose a picture that is chosen and not saved */
  readonly newTab = input(false);
  /** a picture of a package: it is not on the front page by itself */
  readonly inPackage = input(false);
  private readonly users = inject(JigsawUserService);
  protected readonly router = inject(Router);
  protected readonly publicOffered = computed(() => this.users.isAdmin() || this.visibility() === 'everyone');
  /** on the front page, and the one who looks is no admin: there is nothing to choose */
  protected readonly locked = computed(() => !this.users.isAdmin() && !this.inPackage() && this.visibility() === 'everyone');
  protected readonly sharedLocked = computed(() => !this.users.isAdmin() && this.visibility() !== 'shared' && this.visibility() !== 'everyone' && !AccountLimits.verified(this.users.acting()));
}
