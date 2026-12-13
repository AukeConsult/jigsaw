import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { GuideDocument } from '../../../app/guide/guide-document';
import { InstallDocument } from '../../../app/guide/install-document';
import { Welcome } from '../../../app/jigsaw/welcome/welcome';
import { displayMode } from '../../../app/core/platform';
import { version } from '../../../environments/version';
import { HelpPage } from '../../help-pages';

/** The documents of the info, one for each page (the route data `doc`). */
type InfoDoc = 'welcome' | 'help' | 'about' | 'terms' | 'privacy' | 'install';

/**
 * The page of the routes `/play/info/welcome`, `help`, `about`, `terms`, `privacy` and `install`, **the info about the app**: one page component, and which document it frames is in the route data. The documents are
 * shared components, which it only frames: the welcome (`app-welcome`), the help, the about page, the terms of use and the privacy statement (`app-guide-document`) and how to install the app (`app-install-document`). The pages are in the menu of the helper
 * (`infoMenu`, every page one entry), so there is no strip of tabs on the page, and Back is in that menu. **All that is read lies on white with a frame round it**, so no words lie on the theme's pattern (the fine print has a white frame of its own). Every page is at most 1200 px wide like the others (`page-max`, and `guide-full` lets the documents use it); on the home page the entry of the menu is Info, which opens the welcome. `/play/info/help/<name>` is the help of one page of the app (`help-pages.ts`), with a way on to `/play/info/help`, **the table of contents** (`jigsaw-guide.md`: a link to every help page).
 *
 * **Under the About page, and no other, is the fine print**: the company, the organisation number and the copyright (`jigsaw-company.md`, in each language). It is written there once, as a note under the page (`.page-note`: centred, at most
 * half the window wide), on white with a frame as the page above it, small and in the full colour of the text, and in none of the documents (the terms and the privacy statement send the reader here). **The very last line is the version of the
 * app.** The footer is never higher than the bottom of what is seen (`play-info` in `styles.scss`).
 */
@Component({
  selector: 'play-info',
  imports: [Welcome, GuideDocument, InstallDocument, RouterLink, TranslocoDirective],
  providers: [provideTranslocoScope('play', 'guide')],
  template: `
    <main class="container-fluid page-margin page-max guide-full">
      <div class="bg-white border rounded-3 shadow-sm p-3 p-md-4">
      @switch (doc) {
        @case ('welcome') {
          <app-welcome [bare]="true" />
        }
        @case ('help') {
          <app-guide-document [name]="page ? 'help/' + page + '.md' : 'jigsaw-guide.md'" />
          @if (page) {
            <!-- the help of one page leads on to the table of contents -->
            <p *transloco="let t"><a class="link-action" routerLink="/play/info/help" [replaceUrl]="true"><i class="bi bi-book" aria-hidden="true"></i> {{ t('play.helpAll') || 'All help topics' }}</a></p>
          }
        }
        @case ('about') {
          <app-guide-document name="jigsaw-about.md" />
        }
        @case ('terms') {
          <app-guide-document name="jigsaw-terms.md" />
        }
        @case ('privacy') {
          <app-guide-document name="jigsaw-privacy.md" />
        }
        @case ('install') {
          <app-install-document />
        }
      }
      </div>
    </main>
    @if (doc === 'about') {
      <footer class="container-fluid page-margin page-max guide-full mt-auto">
        <div class="fine-print page-note bg-white border rounded-3 shadow-sm p-3 mb-3">
          <app-guide-document name="jigsaw-company.md" [quiet]="true" />
          <!-- which build this is: one more for every build, so an app (Windows, Android, a browser) can be told from another -->
          <p class="mb-0" *transloco="let t">{{ t('guide.version') || 'Version' }} {{ version.name }}@if (version.dev) { · {{ t('guide.devBuild') || 'development build' }}} · {{ mode }}</p>
        </div>
      </footer>
    }
  `,
})
export class PlayInfo {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  protected readonly doc: InfoDoc = this.data['doc'];
  /** on the help: the page of the app it is the help of (none: the whole guide) */
  protected readonly page: HelpPage | undefined = this.data['page'];
  protected readonly version = version;
  /** how the page is shown (`browser` in a tab, another in an installed app): what to tell when a sign-in does not work in an app */
  protected readonly mode = displayMode();
}
