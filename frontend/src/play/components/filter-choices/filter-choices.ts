import { Component, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawFilterBar } from '../../../app/jigsaw/jigsaw-filter/jigsaw-filter';
import { JigsawSearchRequest, JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawFilter, JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { JigsawFacets } from '../../../app/models/shared/jigsaw-search';
import { ShareButton } from '../../../app/jigsaw/share-button/share-button';
import { ListView } from '../../list-view';
import { PlayListFilter } from '../../play-list-filter';

/**
 * **The choices of what pictures the list shows, in a frame of their own** (`app-jigsaw-filter` on a plain background, not on the soft pattern of the page): the one thing the Filter page and the dropdown under the quick
 * choices of the home page both frame. What is ticked is kept at once on the device and with the user (`PlayListFilter`) and is what the list is filtered by; how many match, and how many there are for each choice, is counted by
 * the server (`/jigsaw-search/facets`). `nothing` tells the page round it that no picture and no package match.
 * **Refresh**, under the counts, loads the app again, so that everything is read anew and nothing it kept is used.
 * **Share selection**, beside it, shares a link that holds the choices (`JigsawFilters.linkQuery`, opened by `sharedFilterGuard`); it is there while something is chosen and matches, for anybody: there is nothing of theirs in it.
 */
@Component({
  selector: 'play-filter-choices',
  imports: [JigsawFilterBar, ShareButton, TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'card card-body d-block position-relative' },
  template: `<ng-container *transloco="let t">@if (closable()) {
      <button type="button" class="btn-close position-absolute top-0 end-0 m-2 z-1" [attr.aria-label]="t('play.close') || 'Close'" (click)="closed.emit()"></button>
    }
    <app-jigsaw-filter [(filter)]="filter" [facets]="facets()" />
    <div class="d-flex flex-wrap justify-content-center gap-2">
      @if (link(); as url) {
        <app-share-button [url]="url" name="Karin's jigsaw" subject="filter" look="btn btn-outline-primary" [label]="t('play.shareSelection') || 'Share selection'" />
      }
      <button type="button" class="btn btn-outline-primary" [disabled]="refreshing()" (click)="refresh()"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> {{ t('play.readAgain') || 'Refresh' }}</button>
    </div></ng-container>`,
})
export class PlayFilterChoices implements OnInit {
  private readonly service = inject(JigsawService);
  private readonly users = inject(JigsawUserService);
  private readonly list = inject(PlayListFilter);
  private readonly view = inject(ListView);

  /** a close button in the upper right corner (the dropdown of the home page has one; the Filter page has none) */
  readonly closable = input(false);
  /** the close button was pressed */
  readonly closed = output<void>();
  /** what the list is filtered by */
  protected readonly filter = signal<JigsawFilter>(this.list.filter());
  /** how many pictures there are for each choice, with the rest of what is chosen kept (null until they are counted, or when they could not be) */
  readonly facets = signal<JigsawFacets | null>(null);
  /** the counts say that nothing matches: no picture and no package */
  readonly nothing = computed(() => this.facets()?.total === 0 && !this.facets()?.packages);
  /** the address that opens the home page with these choices ('' when there is nothing to share) */
  protected readonly link = computed(() => {
    const query = JigsawFilters.linkQuery({ ...this.filter(), ...(this.view.starred() ? { starred: true as const } : {}) });
    return query && !this.nothing() ? `${window.location.origin}/play/list?${query}` : '';
  });
  /** Refresh was pressed: the app is loading again */
  protected readonly refreshing = signal(false);

  /** Everything is read again: the app is loaded anew (the lists, names, places and counts it kept are gone with it). A choice just made is kept with the user first. */
  protected async refresh(): Promise<void> {
    this.refreshing.set(true);
    await this.list.saveNow();
    window.location.reload();
  }

  /** only the answer to the last count is used */
  private asked = 0;

  constructor() {
    // the filter that the user's own replaces (the user is read after the page is open) is shown
    effect(() => {
      const filter = this.list.filter();
      untracked(() => this.filter.set(filter));
    });
    // every choice is kept as it is made, and counted: one question gives how many match, and how many there are for each choice
    effect(() => {
      const filter = this.filter();
      untracked(() => this.list.set(filter));
      void this.recount(filter);
    });
  }

  async ngOnInit(): Promise<void> {
    await this.users.load(); // the user is read first: what a person may see depends on it
    void this.recount(this.filter());
  }

  private async recount(filter: JigsawFilter): Promise<void> {
    const ticket = ++this.asked;
    try {
      const found = await this.service.facets(JigsawFilters.query(filter) as JigsawSearchRequest);
      if (ticket === this.asked) this.facets.set(found);
    } catch {
      /* the counts stay as they were: the list says if it cannot load */
    }
  }
}
