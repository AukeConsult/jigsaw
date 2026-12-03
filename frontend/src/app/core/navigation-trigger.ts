import { Injectable, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';

/**
 * **How the page that is open was reached**: by going back (Back, or the back of the browser: `popstate`), or not (a press, the logo, the menu: `imperative`). It is told by the router when a navigation starts, **before the page is made**, and kept
 * here, since the page itself may be made after the navigation is done (the router does not say how it was reached then). Started when the app opens (`App`), so no navigation is missed.
 */
@Injectable({ providedIn: 'root' })
export class NavigationTrigger {
  private last = 'imperative';

  constructor() {
    inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) this.last = event.navigationTrigger ?? 'imperative';
    });
  }

  /** the page that is open was reached by going back */
  get wentBack(): boolean {
    return this.last === 'popstate';
  }
}
