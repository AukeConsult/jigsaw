import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { PlayMenu, PlayMenuItem, pageMenu } from './helper/menus';
import { HelpPage } from './help-pages';

/**
 * The menu that goes with the page that is open: the one its route carries in its `data` (`menu`), or, where it has none of its own, that of the route it is under (the deepest that has one); the menu of a plain page when none
 * has. (Angular hands the `data` of a route down to its children only when that route has no component, so the routes are walked here: the info pages are under a master page that has one.)
 */
export function menuOfRoute(router: Router): PlayMenu {
  let menu = pageMenu;
  for (let route: ActivatedRouteSnapshot | null = router.routerState.snapshot.root; route; route = route.firstChild) menu = (route.data['menu'] as PlayMenu | undefined) ?? menu;
  return menu;
}

/** The help page of the page that is open: what its route says in `data.help` (the deepest that says one), or none. */
export function helpOfRoute(router: Router): HelpPage | undefined {
  let help: HelpPage | undefined;
  for (let route: ActivatedRouteSnapshot | null = router.routerState.snapshot.root; route; route = route.firstChild) help = (route.data['help'] as HelpPage | undefined) ?? help;
  return help;
}

/** The alias in the address of the page that is open (`/play/<alias>/…`), or none. */
export function aliasOfRoute(router: Router): string | undefined {
  let alias: string | undefined;
  for (let route: ActivatedRouteSnapshot | null = router.routerState.snapshot.root; route; route = route.firstChild) alias = route.paramMap.get('alias') ?? alias;
  return alias;
}

/** The menu with the alias of the page that is open written into the addresses that have a place for it (`:alias`, the pages of one account). */
export function withAlias(items: readonly PlayMenuItem[], alias: string | undefined): readonly PlayMenuItem[] {
  return alias === undefined ? items : items.map((item) => (item.route?.includes(':alias') ? { ...item, route: item.route.replace(':alias', () => alias) } : item));
}

/** The menu with its entry Help leading to the help of the page that is open. */
export function withHelp(items: readonly PlayMenuItem[], page: HelpPage | undefined): readonly PlayMenuItem[] {
  return page ? items.map((item) => (item.help ? { ...item, route: `${item.route}/${page}` } : item)) : items;
}

/**
 * The tour of the page that is open (`TipTours`): what its route says in `data.tips` (the deepest that says one), else its help page (`data.help`), else `info` for a page of the info (they have a `doc`); none for a page that has none
 * of these.
 */
export function tipsOfRoute(router: Router): string | undefined {
  let page: string | undefined;
  for (let route: ActivatedRouteSnapshot | null = router.routerState.snapshot.root; route; route = route.firstChild) {
    const data = route.data;
    if (typeof data['tips'] === 'string') page = data['tips'];
    else if (typeof data['help'] === 'string') page = data['help'];
    else if (typeof data['doc'] === 'string') page = 'info';
  }
  return page;
}
