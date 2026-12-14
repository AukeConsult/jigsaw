import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { JigsawFilters } from '../app/models/shared/jigsaw-filter';
import { ListView } from './list-view';
import { PlayListFilter } from './play-list-filter';

/**
 * **A link that holds a filter** (`/play/list?categories=nature&…`, made by Share selection): opening it makes that the person's filter, as if they had ticked it, and shows the home page. The switches of the page that would narrow
 * it further (favorites, solved, followed, packages) go off and the star is as the link says. The link's words are then taken out of the address, so coming back to the page never puts them over a later choice.
 */
export const sharedFilterGuard: CanActivateFn = async (route) => {
  const asked = JigsawFilters.fromLink(route.queryParams);
  if (!asked) return true;
  const list = inject(PlayListFilter);
  const view = inject(ListView);
  const router = inject(Router);
  await list.ready.catch(() => undefined); // (the user's own filter is taken when they are read: the link comes after it)
  const { starred, ...filter } = asked;
  list.set(filter);
  view.starred.set(!!starred);
  view.favorites.set(false);
  view.solved.set(false);
  view.followed.set(false);
  view.packages.set(false);
  return new RedirectCommand(router.createUrlTree(['/play/list']), { replaceUrl: true });
};
