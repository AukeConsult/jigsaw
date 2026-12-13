import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { JigsawUserService } from '../jigsaw/jigsaw-user.service';
import { LogonReturn } from '../models/shared/logon';
import { AuthService } from './auth.service';

/**
 * A person who has signed in does not need the sign-in pages: they go to the account page of the app, which still knows where they were going. **Log in pressed by somebody who is signed in already takes up the
 * account of the sign-in first** when it has only one (`takeUpSignInAccount`), so the account page sends them straight back. Not when they were sent here because a call was turned down (`notice`): taking the
 * account up again could then go round for ever.
 */
export const guestGuard: CanActivateFn = async (route) => {
  // inject() works only before the first await, so everything is injected first
  const auth = inject(AuthService);
  const router = inject(Router);
  const users = inject(JigsawUserService);
  await auth.ready;
  if (!auth.user()) return true;
  if (!route.queryParams['notice']) {
    await users.load(); // first the account that played here: it stays when it has a name
    await users.takeUpSignInAccount();
  }
  return router.createUrlTree(['/play/account'], { queryParams: LogonReturn.query(LogonReturn.read(route.queryParams)) });
};
