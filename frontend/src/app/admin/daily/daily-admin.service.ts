import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DailyEntry } from '../../models/shared/daily-picture';
import { JigsawSummary } from '../../models/shared/jigsaw-search';

/** A day an admin has chosen for, with the picture (null: it is not found any more). */
export interface DailyListed {
  entry: DailyEntry;
  picture: JigsawSummary | null;
}

/** What an admin chose for the daily picture (`/jigsaw-daily`, an admin's): the days from today on, one choice for each day. The checks are the service's (`DailyPictures.entryError`). */
@Injectable({ providedIn: 'root' })
export class DailyAdminService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.jigsawApi}/jigsaw-daily`;

  async list(): Promise<DailyListed[]> {
    return (await firstValueFrom(this.http.get<{ entries: DailyListed[] }>(this.base))).entries;
  }

  /** Chooses for the day of the entry, in place of the choice that was there. */
  async put(entry: DailyEntry): Promise<void> {
    const { date, ...choice } = entry;
    await firstValueFrom(this.http.put(`${this.base}/${encodeURIComponent(date)}`, choice));
  }

  async remove(date: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base}/${encodeURIComponent(date)}`));
  }
}
