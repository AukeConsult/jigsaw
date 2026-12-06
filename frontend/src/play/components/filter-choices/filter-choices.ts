import { Component, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawFilterBar } from '../../../app/jigsaw/jigsaw-filter/jigsaw-filter';
import { JigsawSearchRequest, JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawFilter, JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { JigsawFacets } from '../../../app/models/shared/jigsaw-search';
import { PlayListFilter } from '../../play-list-filter';

/**
 * **The choices of what pictures the list shows, in a frame of their own** (`app-jigsaw-filter` on a plain background, not on the soft pattern of the page): the one thing the Filter page and the dropdown under the quick
 * choices of the home page both frame. What is ticked is kept at once on the device and with the user (`PlayListFilter`) and is what the list is filtered by; how many match, and how many there are for each choice, is counted by
 * the server (`/jigsaw-search/facets`). `nothing` tells the page round it that no picture and no package match.
 */
@Component({
  selector: 'play-filter-choices',
  imports: [JigsawFilterBar, TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'card card-body d-block position-relative' },
  template: `<ng-container *transloco="let t">@if (closable()) {
      <button type="button" class="btn-close position-absolute top-0 end-0 m-2 z-1" [attr.aria-label]="t('play.close') || 'Close'" (click)="closed.emit()"></button>
    }
    <app-jigsaw-filter [(filter)]="filter" [facets]="facets()" [idPrefix]="idPrefix()" /></ng-container>`,
})
export class PlayFilterChoices implements OnInit {
  private readonly service = inject(JigsawService);
  private readonly users = inject(JigsawUserService);
  private readonly list = inject(PlayListFilter);

  /** a prefix that keeps the ids of the fields apart when the choices are on a page with another filter */
  readonly idPrefix = input('prefs');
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
