import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { JigsawFilters } from '../app/models/shared/jigsaw-filter';
import { ListView } from './list-view';
import { PlayListFilter } from './play-list-filter';
import { PlayFeedFilters } from './play-feed-filters';
import { JigsawUserService } from '../app/jigsaw/jigsaw-user.service';

/**
 * **A link that holds a filter** (`/play/list?categories=nature&…`, made by Share selection): opening it makes that the person's filter, as if they had ticked it, and shows the home page. The switches of the page that would narrow
 * it further (favorites, solved, followed, packages) go off and the star is as the link says. The link's words are then taken out of the address, so coming back to the page never puts them over a later choice.
 * **A link to the feed of an account** (`/play/<alias>/list?…`) does the same for that feed alone.
 */
export const sharedFilterGuard: CanActivateFn = async (route) => {
  const asked = JigsawFilters.fromLink(route.queryParams);
  if (!asked) return true;
  const list = inject(PlayListFilter);
  const view = inject(ListView);
  const feeds = inject(PlayFeedFilters);
  const users = inject(JigsawUserService);
  const router = inject(Router);
  const { starred, ...filter } = asked;
  const alias = route.params['alias'] as string | undefined;
  if (alias) {
    const account = await users.lookup(alias);
    if (!account) return true; // (the page says there is no such page)
    await feeds.ready.catch(() => undefined);
    feeds.set(account.id, filter, starred ? ['starred'] : []);
    return new RedirectCommand(router.createUrlTree(['/play', alias, 'list']), { replaceUrl: true });
  }
  await list.ready.catch(() => undefined); // (the user's own filter is taken when they are read: the link comes after it)
  list.set(filter);
  view.starred.set(!!starred);
  view.favorites.set(false);
  view.solved.set(false);
  view.followed.set(false);
  view.packages.set(false);
  return new RedirectCommand(router.createUrlTree(['/play/list']), { replaceUrl: true });
};
