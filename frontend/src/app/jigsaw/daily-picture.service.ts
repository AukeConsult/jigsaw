import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { LanguageService } from '../core/language.service';
import { JigsawSummary } from '../models/shared/jigsaw-search';
import { PlayChoice } from '../models/shared/play';

/**
 * **The daily picture of the home page** (`GET /jigsaw-search/daily`): the service picks it, the same for everybody for a day, so this only asks. Read each time the home page is opened. **Hide lasts only until the page is
 * loaded again** (in memory, not kept on the device, on purpose: rule 12 of `CLAUDE.md` lists it among what is not kept), **and only for the day it was pressed: the next UTC day the card is there again and the picture is read
 * again, also in a tab that has been open all night, until the person hides that day's picture.**
 */
@Injectable({ providedIn: 'root' })
export class DailyPictureService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService).lang;

  /** today's picture (null: none yet, or none is of class A); what was read before stays while it is read again */
  readonly picture = signal<JigsawSummary | null>(null);
  /** the cut it is played with: what an admin chose for the day, else the preset (the service says which) */
  readonly choice = signal<PlayChoice | null>(null);
  /** the UTC day it was hidden on (null: not hidden) */
  private readonly hiddenOn = signal<string | null>(null);
  /** today, as the service counts it (UTC): what moves a tab that stays open into the next day */
  private readonly today = signal(DailyPictureService.dayOf(Date.now()));
  /** the person has hidden today's picture: it is not shown again until the app is loaded anew, or tomorrow */
  readonly hidden = computed(() => this.hiddenOn() === this.today());

  constructor() {
    // a tab left open over midnight, or a device that slept through it: the new day is noticed when the timer fires and when the person comes back to the tab
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.newDay());
    this.watchMidnight();
  }

  /** the UTC day (`YYYY-MM-DD`) of a moment */
  static dayOf(ms: number): string {
    return new Date(ms).toISOString().slice(0, 10);
  }

  /** Reads it again. No picture, or one that cannot be read, is no daily picture: the page is the pictures. */
  async load(): Promise<void> {
    try {
      const found = await firstValueFrom(this.http.get<{ picture?: JigsawSummary; choice?: PlayChoice }>(`${environment.jigsawApi}/jigsaw-search/daily`, { params: new HttpParams().set('language', this.language()) }));
      this.picture.set(found.picture ?? null);
      this.choice.set(found.choice ?? null);
    } catch {
      /* none: the page is the pictures */
    }
  }

  hide(): void {
    this.hiddenOn.set(this.today());
  }

  /** If the day has changed since the picture was read: the card is shown again, and the new picture is read. */
  private newDay(): void {
    const day = DailyPictureService.dayOf(Date.now());
    if (day === this.today()) return;
    this.today.set(day);
    void this.load();
  }

  private watchMidnight(): void {
    const now = Date.now();
    const nextMidnight = Date.parse(DailyPictureService.dayOf(now)) + 24 * 60 * 60_000;
    setTimeout(() => {
      this.newDay();
      this.watchMidnight();
    }, nextMidnight - now + 1000);
  }
}
