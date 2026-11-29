import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { JigsawUserService } from './jigsaw-user.service';

/** A page for a publisher or an admin: anybody else goes home. Only a convenience: the server decides what each level may do. */
export const publisherGuard: CanActivateFn = async () => {
  const users = inject(JigsawUserService); // everything is injected first: inject() works only before the first await
  const router = inject(Router);
  await users.load();
  return users.mayPublish() ? true : router.createUrlTree(['/']);
};

/** The editor of a package, for a publisher or an admin: anybody else is led to the page of the package, to look at it. (Whether this package is theirs to change the server says when it is read.) */
export const packageEditorGuard: CanActivateFn = async (route) => {
  const users = inject(JigsawUserService); // everything is injected first: inject() works only before the first await
  const router = inject(Router);
  await users.load();
  return users.mayPublish() ? true : router.createUrlTree(['/play/package', route.paramMap.get('id')]);
};
