import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { isAndroid, isSocialBrowser, openInBrowser } from '../../core/platform';

/**
 * **A notice for somebody who opened the page from another app** (Messenger, Facebook, Instagram, …: `isSocialBrowser`): that app's own small browser cannot sign in with Google, so the page says so and offers the
 * device's own browser. On Android a button opens the same page there (`openInBrowser`, an intent without a package: the browser the person has chosen); an iPhone cannot be sent, so it says where the app's menu has
 * Open in Safari, and a button copies the link to paste there. Nothing is shown anywhere else (`SocialBrowsers`, `docs/guide/users-and-logon.md`, "Opened from another app").
 */
@Component({
  selector: 'app-browser-notice',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawShell')],
  host: { class: 'd-block' },
  template: `
    @if (social) {
      <div class="alert alert-warning vstack gap-2 text-center" role="note" *transloco="let t">
        <p class="mb-0">{{ t('jigsawShell.browserNotice') || 'You opened this in the browser of another app, where signing in with Google does not work.' }}</p>
        @if (android) {
          <button type="button" class="btn btn-primary" (click)="open()"><i class="bi bi-box-arrow-up-right me-2" aria-hidden="true"></i>{{ t('jigsawShell.browserOpen') || 'Open in my browser' }}</button>
        } @else {
          <p class="mb-0 small">{{ t('jigsawShell.browserMenu') || 'Open the menu of the app (the three dots or the share icon) and choose Open in Safari or Open in browser, or copy the link and paste it there.' }}</p>
          <button type="button" class="btn btn-primary" (click)="copy()"><i class="bi me-2" [class.bi-link-45deg]="!copied()" [class.bi-check-lg]="copied()" aria-hidden="true"></i>{{ copied() ? (t('jigsawShell.copied') || 'Link copied') : (t('jigsawShell.copyLink') || 'Copy link') }}</button>
        }
      </div>
    }
  `,
})
export class BrowserNotice {
  private readonly router = inject(Router);
  protected readonly social = isSocialBrowser();
  protected readonly android = isAndroid();
  protected readonly copied = signal(false);

  /** this page, in the device's own browser */
  protected open(): void {
    openInBrowser(this.router.url);
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.copied.set(true);
    } catch {
      /* no clipboard: the address is in the address bar of the app's browser */
    }
  }
}
