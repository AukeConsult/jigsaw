import { HttpClient } from '@angular/common/http';
import { Component, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../core/language.service';
import { renderMarkdown } from '../core/markdown';

/**
 * **A user guide, shown from its Markdown file** (the document, with no page round it: the app's info page frames it, at `/play/info/help`, `/play/info/about`, `/play/info/terms` and `/play/info/privacy`): the guide of the language chosen
 * (`i18n/<language>/<name>`), else the English one. Which guide is the input `name` (`jigsaw-guide.md`, `jigsaw-about.md`, `jigsaw-terms.md`, `jigsaw-privacy.md`, and `jigsaw-company.md`, the fine print under the info pages).
 */
@Component({
  selector: 'app-guide-document',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('guide')],
  template: `
    <ng-container *transloco="let t">
      <article class="guide mx-auto" [attr.aria-label]="t('guide.tabGuide') || 'Help'">
        @if (quiet() && html() === null) {
          <!-- a small part of a page: nothing is said while it is read, or if it can not be -->
        } @else if (failed()) {
          <div class="alert alert-danger py-2 small" role="alert">{{ t('guide.failed') || 'Could not load the help.' }}</div>
        } @else if (html() === null) {
          <p class="text-body-secondary">{{ t('guide.opening') || 'Opening the help…' }}</p>
        } @else {
          <div class="markdown" [innerHTML]="html()" (click)="follow($event)"></div>
        }
      </article>
    </ng-container>
  `,
})
export class GuideDocument {
  private readonly http = inject(HttpClient);
  /** the file of the guide */
  readonly name = input('jigsaw-guide.md');
  /** say nothing while the text is read, or when it can not be */
  readonly quiet = input(false);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);

  /** A link of the text to a page of the app: the app goes there itself (the browser would load it all anew). An info page takes the place of the one that is open in the history, as in the menu. */
  protected follow(event: MouseEvent): void {
    const href = (event.target as Element).closest('a')?.getAttribute('href');
    if (!href?.startsWith('/play/') || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    void this.router.navigateByUrl(href, { replaceUrl: href.startsWith('/play/info/') });
  }

  /** the guide as HTML (null: not read yet) */
  readonly html = signal<string | null>(null);
  readonly failed = signal(false);

  constructor() {
    effect(() => {
      void this.load(this.language.lang(), this.name());
    });
  }

  private async load(lang: string, name: string): Promise<void> {
    const url = (file: string) => new URL(file, document.baseURI).href;
    const read = (file: string) => firstValueFrom(this.http.get(url(file), { responseType: 'text' }));
    this.failed.set(false);
    // the guide of the language, else the English one
    const places = [`i18n/${lang}/${name}`, `i18n/en/${name}`];
    try {
      let text: string | null = null;
      for (const place of places) {
        try {
          const got = await read(place);
          if (/^\s*<(!doctype|html)/i.test(got)) continue; // a host that answers a missing file with the page of the app (it is not a guide)
          text = got;
          break;
        } catch {
          /* not there: the next place */
        }
      }
      if (text === null) throw new Error('no guide');
      this.html.set(renderMarkdown(text));
    } catch {
      this.failed.set(true);
    }
  }
}
