import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppUpdate } from './core/app-update';
import { NavigationTrigger } from './core/navigation-trigger';
import { onAccountChangedElsewhere } from './core/stored-user';
import { TextLook } from './jigsaw/text-look';

/**
 * The root of Karin's jigsaw: it only holds the page that is open (the app, the admin or signing in: each brings its own frame, see `app.routes.ts`).
 * It also says how big the person likes the text and in which letters (`TextLook`), so every page follows it, the admin and signing in too.
 * The browser's own menu (right click, or a long press on a touch screen) is never opened, on any page and any device: only a field to type in keeps it, for copy and paste.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
  host: { '(document:contextmenu)': 'noBrowserMenu($event)', '[attr.data-text-size]': 'text.value().size', '[attr.data-font]': 'text.value().font' },
})
export class App {
  protected readonly text = inject(TextLook);

  /** starts to look for a newer version of the web app, and loads it again when another tab changes which account is active */
  constructor() {
    inject(AppUpdate);
    inject(NavigationTrigger); // starts to see how each page is reached (by going back or not)
    onAccountChangedElsewhere(() => location.reload());
  }

  protected noBrowserMenu(event: Event): void {
    if (!(event.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) event.preventDefault();
  }
}
