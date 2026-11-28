import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccountLimits } from '../models/shared/account-limits';
import { JigsawUserService } from './jigsaw-user.service';

/** A page for a verified (locked) account, such as My packages: an open account has no packages, so it goes to its pictures. Only a convenience: the server decides who may have a package. */
export const verifiedGuard: CanActivateFn = async () => {
  const users = inject(JigsawUserService); // everything is injected first: inject() works only before the first await
  const router = inject(Router);
  await users.load();
  return AccountLimits.verified(users.acting()) ? true : router.createUrlTree(['/play/mine/pictures']);
};
