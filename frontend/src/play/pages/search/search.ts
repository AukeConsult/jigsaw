import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { preferenceSignal } from '../../../app/core/preferences';
import { AccountAvatar } from '../../../app/jigsaw/account-avatar/account-avatar';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';
import { FeedTile } from '../../../app/jigsaw/feed-tile/feed-tile';
import { GlobalSearchService } from '../../../app/jigsaw/global-search.service';
import { LoadMore } from '../../../app/load-more/load-more';
import { Revealed } from '../../../app/load-more/revealed';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { FeedItems } from '../../../app/models/shared/feed-item';
import { CategoryHit, GlobalAnswer, GlobalSearch } from '../../../app/models/shared/global-search';
import { PlayCard } from '../../components/play-card/play-card';

/** A pause after the last key before the service is asked (milliseconds): nothing is asked for at every key. */
const PAUSE_MS = 400;

/**
 * The page of the route `/play/search`, **Search** of the main menu: one box of words that finds **accounts, categories, pictures and packages** at once, each kind under a heading and each a way to its own page: an account to
 * its pages, a category to the pictures in it (the home page with that category as the filter), a picture to the page before its puzzle, a package to its page. What may be found of accounts, pictures and packages is the
 * service's rule (`FeedEngine.search`: the same as the home page and the pages of the accounts, never a private or hidden picture); the categories are the app's own fixed list, found here by their names in the reader's language
 * (`GlobalSearch.categories`). (Pressing an account makes it the one the main menu leads back to: `app-account-link` does that wherever a name is shown.) The page asks the service after a pause in typing and for at least two letters, and draws the answer. The words are kept on the device (rule 12), so coming back from a result finds the list again.
 */
@Component({
  selector: 'play-search',
  imports: [TranslocoDirective, RouterLink, AccountAvatar, AccountLink, FeedTile, PlayCard, LoadMore, TileSizeSwitch],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawCategories')],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin" *transloco="let t">
    <h1 class="page-title mb-3"><i class="bi bi-search me-2" aria-hidden="true"></i>{{ t('play.search') || 'Search' }}</h1>
    <div class="input-group mb-3" data-tip="search-box">
      <input class="form-control" type="search" name="search" autocomplete="off" maxlength="60" [value]="text()" [attr.placeholder]="t('play.searchPage.placeholder') || 'Accounts, categories, pictures and packages'" [attr.aria-label]="t('play.search') || 'Search'" (input)="text.set($any($event.target).value)">
      @if (text()) {
        <button type="button" class="btn btn-outline-secondary" [attr.title]="t('play.searchPage.clear') || 'Clear'" [attr.aria-label]="t('play.searchPage.clear') || 'Clear'" (click)="text.set('')"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      }
    </div>
    @let kinds = categoriesFor(t);
    @if (failed()) {
      <p class="alert alert-warning" role="alert">{{ t('play.searchPage.failed') || 'The search could not be done. Try again.' }}</p>
    } @else if (!askable()) {
      <p class="text-body-secondary text-center py-4 mb-0">{{ t('play.searchPage.short') || 'Write at least two letters.' }}</p>
    } @else if (!answer()) {
      <div class="text-center py-4"><span class="spinner-border" role="presentation" aria-hidden="true"></span></div>
    } @else if (nothing() && !kinds.length) {
      <p class="text-body-secondary text-center py-4 mb-0" role="status">{{ t('play.searchPage.none', { text: asked() }) || 'Nothing was found.' }}</p>
    } @else {
      @if (answer()!.accounts.total) {
        <section class="mb-4">
          <h2 class="subsection-title">{{ t('play.searchPage.accounts') || 'Accounts' }}</h2>
          <ul class="list-group">
            @for (account of answer()!.accounts.items; track account.id) {
              <li class="list-group-item d-flex align-items-center gap-3">
                <app-account-avatar [id]="account.id" [at]="account.pictureAt" />
                <span class="col text-break"><app-account-link [id]="account.id" [alias]="account.username" [name]="account.name" /> <span class="text-body-secondary small ms-1">{{ account.username }}</span></span>
              </li>
            }
          </ul>
          @if (answer()!.accounts.total > answer()!.accounts.items.length) {
            <p class="text-body-secondary small mt-1 mb-0">{{ t('play.searchPage.narrow', { shown: answer()!.accounts.items.length, total: answer()!.accounts.total }) || 'Write more of the words to narrow it.' }}</p>
          }
        </section>
      }
      @if (kinds.length) {
        <section class="mb-4">
          <h2 class="subsection-title">{{ t('play.searchPage.categories') || 'Categories' }}</h2>
          <div class="list-group">
            @for (category of kinds; track category.key) {
              <a class="list-group-item list-group-item-action d-flex align-items-center gap-3" routerLink="/play/list" [queryParams]="{ categories: category.key }">
                <i class="bi {{ category.icon }}" aria-hidden="true"></i>
                <span class="col text-break">{{ category.name }}@if (category.parent) {<span class="text-body-secondary small ms-2">{{ category.parent }}</span>}</span>
                <i class="bi bi-chevron-right text-body-secondary" aria-hidden="true"></i>
              </a>
            }
          </div>
        </section>
      }
      @if (answer()!.packages.total || answer()!.pictures.total) {
        <div class="d-flex justify-content-end mb-2"><app-tile-size-switch /></div>
      }
      @if (answer()!.packages.total) {
        <section class="mb-4">
          <h2 class="subsection-title">{{ t('play.searchPage.packages') || 'Packages' }}</h2>
          <div class="row tile-grid row-cols-3 row-cols-sm-4 row-cols-lg-5 row-cols-xxl-6 g-2 g-sm-3">
            @for (pack of packages(); track pack.id) {
              <div class="col"><app-feed-tile [item]="pack" /></div>
            }
          </div>
          @if (answer()!.packages.total > packages().length) {
            <p class="text-body-secondary small mt-1 mb-0">{{ t('play.searchPage.narrow', { shown: packages().length, total: answer()!.packages.total }) || 'Write more of the words to narrow it.' }}</p>
          }
        </section>
      }
      @if (answer()!.pictures.total) {
        <section class="mb-4">
          <h2 class="subsection-title">{{ t('play.searchPage.pictures') || 'Pictures' }}</h2>
          <div class="row tile-grid row-cols-2 row-cols-sm-3 row-cols-lg-4 row-cols-xxl-6 g-2 g-sm-3">
            @for (picture of revealed.shown(); track picture.id) {
              <div class="col"><play-card [jigsaw]="picture" [wholeCard]="true" /></div>
            }
          </div>
          @if (revealed.hasMore()) {
            <app-load-more [loading]="false" [read]="revealed.shown()" (more)="revealed.more()" />
          } @else if (answer()!.pictures.total > answer()!.pictures.items.length) {
            <p class="text-body-secondary small mt-1 mb-0">{{ t('play.searchPage.narrow', { shown: answer()!.pictures.items.length, total: answer()!.pictures.total }) || 'Write more of the words to narrow it.' }}</p>
          }
        </section>
      }
    }
  </main>`,
})
export class PlaySearch {
  private readonly search = inject(GlobalSearchService);

  /** what is typed, kept on the device */
  protected readonly text = preferenceSignal('play.searchText', '', (v): v is string => typeof v === 'string');
  /** what the service said (null: not asked yet, or asking) and for which words */
  protected readonly answer = signal<GlobalAnswer | null>(null);
  protected readonly asked = signal('');
  protected readonly failed = signal(false);

  protected readonly askable = computed(() => GlobalSearch.askable(this.text()));
  protected readonly nothing = computed(() => !!this.answer() && GlobalSearch.isEmpty(this.answer()!));
  protected readonly packages = computed(() => (this.answer()?.packages.items ?? []).map((data) => FeedItems.of(data)));
  protected readonly revealed = new Revealed(() => this.answer()?.pictures.items ?? []);

  private ticket = 0;

  /** The categories that fit what is typed, by their names in the language that is chosen (`t` of the page: the names are texts of the app). Found at once, with no question to the service, since the list is the app's own. */
  protected categoriesFor(t: (key: string) => string): CategoryHit[] {
    const words = this.text().trim();
    return GlobalSearch.askable(words) ? GlobalSearch.categories(words, (key) => t(`jigsawCategories.name.${key}`)) : [];
  }

  constructor() {
    // asked a moment after the last key, never at every key; an answer that comes after a newer question is dropped
    effect((onCleanup) => {
      const words = this.text().trim();
      untracked(() => {
        this.failed.set(false);
        if (!GlobalSearch.askable(words)) {
          ++this.ticket;
          this.answer.set(null);
          return;
        }
        const timer = setTimeout(() => void this.ask(words), PAUSE_MS);
        onCleanup(() => clearTimeout(timer));
      });
    });
  }

  private async ask(words: string): Promise<void> {
    const ticket = ++this.ticket;
    try {
      const answer = await this.search.find(words);
      if (ticket !== this.ticket) return;
      this.asked.set(words);
      this.revealed.reset();
      this.answer.set(answer);
    } catch {
      if (ticket === this.ticket) this.failed.set(true);
    }
  }
}
