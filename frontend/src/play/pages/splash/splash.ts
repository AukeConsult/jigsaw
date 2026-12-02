import { Component } from '@angular/core';
import { Welcome } from '../../../app/jigsaw/welcome/welcome';
import { welcomeShown } from '../../welcome-splash';

/**
 * The page of the route `/play/splash`: **the welcome splash** (`welcomeGuard` leads here from the home page, once every 24 hours on a device), nothing but the welcome (the component `app-welcome`, the same as on the info pages), which
 * says **Welcome back** to a device that has seen it before. It has no menu (`nullMenu`) and no Back, since it is where a visit begins: **Show pictures** in the welcome goes on to the home page.
 */
@Component({
  selector: 'play-splash',
  imports: [Welcome],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin page-max"><app-welcome [back]="back" /></main>`,
})
export class PlaySplash {
  /** this device has had the splash before (being shown is kept as the page is made) */
  protected readonly back = welcomeShown();
}
