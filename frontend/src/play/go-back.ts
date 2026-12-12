import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { pageBeforeInfo } from './last-page';

/** Back, Cancel and Close: back to the page the person came from; to the home page when this was the first page of the visit (there is nothing in the app to go back to then). */
export function goBack(location: Location, router: Router): void {
  if (((location.getState() as { navigationId?: number } | null)?.navigationId ?? 1) > 1) location.back();
  else void router.navigateByUrl('/play/list');
}

/** Back of the menu: as `goBack`, but from the info pages it leaves the info in one press, however many of them were opened. */
export function backFromPage(location: Location, router: Router): void {
  if (/^\/play\/info(\/|$)/.test(router.url)) void router.navigateByUrl(pageBeforeInfo(), { replaceUrl: true });
  else goBack(location, router);
}
