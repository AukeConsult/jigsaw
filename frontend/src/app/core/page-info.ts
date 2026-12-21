import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

/** The name of the app, in the title of every page. */
export const APP_NAME = "Karin's jigsaw";
/** What a page that says nothing of its own is described as (the same words as `index.html`). */
const DEFAULT_DESCRIPTION = 'Make a jigsaw puzzle from any picture and put it together on the screen.';
/** The address of the site: the one a search engine is told is the page's own, whichever address it was read at (`karins-jigsaw.firebaseapp.com` is the same site). */
const SITE = 'https://karins-jigsaw.web.app';
/** The longest description a search engine shows. */
const DESCRIPTION_MAX = 160;

/**
 * **What a search engine and a posted link read of the page that is open**: its title, its description and its canonical address. The route says the title of a page (`title:` in the routes), and this puts the name of the app after it;
 * a page that shows one thing (a picture, a package, an account) says what it is (`about`) when it has read it, and that goes on until the next page is opened, which sets all of it right again.
 */
@Injectable({ providedIn: 'root' })
export class PageInfo {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);

  /** A page by its own title (the name of the app after it); none: the name of the app alone. A page that says nothing of its own has the description of the app. */
  page(words: string | undefined, path?: string): void {
    this.title.setTitle(words ? `${words} – ${APP_NAME}` : APP_NAME);
    this.describe(words ?? APP_NAME, DEFAULT_DESCRIPTION);
    if (path !== undefined) this.canonical(`${SITE}${path}`);
  }

  /** What the page is about, once it has read it: the name and a few words of what it is. */
  about(name: string, description?: string): void {
    const words = (description ?? '').replace(/\s+/g, ' ').trim();
    this.title.setTitle(`${name} – ${APP_NAME}`);
    this.describe(name, words ? (words.length > DESCRIPTION_MAX ? `${words.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…` : words) : DEFAULT_DESCRIPTION);
  }

  private describe(title: string, description: string): void {
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
  }

  private canonical(href: string): void {
    const head = this.document.head;
    const link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]') ?? head.appendChild(Object.assign(this.document.createElement('link'), { rel: 'canonical' }));
    link.href = href;
  }
}

/** The title of a page is what its route says, with the name of the app after it (`PageInfo`). The address with no query and no fragment is its canonical one. */
@Injectable()
export class PlayTitleStrategy extends TitleStrategy {
  private readonly info = inject(PageInfo);

  // (the router is not asked for: it needs this strategy to be made, so asking it for anything makes a circle)
  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.info.page(this.buildTitle(snapshot), snapshot.url.split(/[?#]/)[0]);
  }
}
