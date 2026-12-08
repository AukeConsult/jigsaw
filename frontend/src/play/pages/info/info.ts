import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { GuideDocument } from '../../../app/guide/guide-document';
import { InstallDocument } from '../../../app/guide/install-document';
import { Welcome } from '../../../app/jigsaw/welcome/welcome';
import { HelpPage } from '../../help-pages';
import { BackLink } from '../../../app/back-link/back-link';

/** The documents of the info, one for each page (the route data `doc`). */
type InfoDoc = 'welcome' | 'help' | 'about' | 'terms' | 'privacy' | 'install';

/**
 * The page of the routes `/play/info/welcome`, `help`, `about`, `terms`, `privacy` and `install`, **the info about the app**: one page component, and which document it frames is in the route data. They are all under the master page of the info (`PlayInfoFrame`), which has the fine print. The documents are
 * shared components, which it only frames: the welcome (`app-welcome`), the help, the about page, the terms of use and the privacy statement (`app-guide-document`) and how to install the app (`app-install-document`). The pages are in the menu of the helper
 * (`infoMenu`, every page one entry), so there is no strip of tabs on the page, and Back is on top of each page. **All that is read lies on white with a frame round it**, so no words lie on the theme's pattern (the fine print has a white frame of its own, `PlayInfoFrame`). Every page is at most 1200 px wide like the others (`page-max`, and `guide-full` lets the documents use it); on the home page the entry of the menu is Info, which opens the welcome. `/play/info/help/<name>` is the help of one page of the app (`help-pages.ts`), with a way on to `/play/info/help`, **the table of contents** (`jigsaw-guide.md`: a link to every help page).
 */
@Component({
  selector: 'play-info',
  imports: [Welcome, GuideDocument, InstallDocument, RouterLink, TranslocoDirective, BackLink],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    <main class="container-fluid page-margin page-max guide-full">
      <div class="bg-white border rounded-3 shadow-sm p-3 p-md-4">
      <app-back-link class="mb-2" />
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
  `,
})
export class PlayInfo {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  protected readonly doc: InfoDoc = this.data['doc'];
  /** on the help: the page of the app it is the help of (none: the whole guide) */
  protected readonly page: HelpPage | undefined = this.data['page'];
}
