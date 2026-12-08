import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { GuideDocument } from '../../../app/guide/guide-document';
import { version } from '../../../environments/version';
import { displayMode } from '../../../app/core/platform';

/**
 * **The master page of the info, `/play/info`**: the page that is open (welcome, help, about, terms or install, `PlayInfo`) and under it, on every one of them, **the fine print**: the company, the organisation number and the
 * copyright (`jigsaw-company.md`, in each language). It is written there once, as a note under the page (`.page-note`: centred, at most half the window wide), on white with a frame as the page above it, small and in the full colour of the text, and in none of the documents. **The very last line is the version of the app.** The footer is never higher than the bottom of what is seen (`play-info-frame` in `styles.scss`).
 */
@Component({
  selector: 'play-info-frame',
  imports: [RouterOutlet, GuideDocument, TranslocoDirective],
  providers: [provideTranslocoScope('guide')],
  template: `
    <router-outlet />
    <footer class="container-fluid page-margin page-max guide-full mt-auto">
      <div class="fine-print page-note bg-white border rounded-3 shadow-sm p-3 mb-3">
        <app-guide-document name="jigsaw-company.md" [quiet]="true" />
        <!-- which build this is: one more for every build, so an app (Windows, Android, a browser) can be told from another -->
        <p class="mb-0" *transloco="let t">{{ t('guide.version') || 'Version' }} {{ version.name }}@if (version.dev) { · {{ t('guide.devBuild') || 'development build' }}} · {{ mode }}</p>
      </div>
    </footer>
  `,
})
export class PlayInfoFrame {
  protected readonly version = version;
  /** how the page is shown (`browser` in a tab, another in an installed app): what to tell when a sign-in does not work in an app */
  protected readonly mode = displayMode();
}
