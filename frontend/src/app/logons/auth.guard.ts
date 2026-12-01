import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { LogonReturn } from '../models/shared/logon';
import { AuthService } from './auth.service';

/** A person who has signed in does not need the sign-in pages: they go to the account page of the app, which still knows where they were going. */
export const guestGuard: CanActivateFn = async (route) => {
  // inject() works only before the first await, so everything is injected first
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.user() ? router.createUrlTree(['/play/account'], { queryParams: LogonReturn.query(LogonReturn.read(route.queryParams)) }) : true;
};
