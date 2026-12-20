import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { LanguageService } from '../core/language.service';
import { JigsawSummary } from '../models/shared/jigsaw-search';
import { PlayChoice } from '../models/shared/play';

/**
 * **The daily picture of the home page** (`GET /jigsaw-search/daily`): the service picks it, the same for everybody for a day, so this only asks. Read each time the home page is opened. **Hide lasts only until the page is
 * loaded again** (a flag in memory, not kept on the device, on purpose: rule 12 of `CLAUDE.md` lists it among what is not kept).
 */
@Injectable({ providedIn: 'root' })
export class DailyPictureService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService).lang;

  /** today's picture (null: none yet, or none is of class A); what was read before stays while it is read again */
  readonly picture = signal<JigsawSummary | null>(null);
  /** the cut it is played with: what an admin chose for the day, else the preset (the service says which) */
  readonly choice = signal<PlayChoice | null>(null);
  /** the person has hidden it: it is not shown again until the app is loaded anew */
  readonly hidden = signal(false);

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
    this.hidden.set(true);
  }
}
