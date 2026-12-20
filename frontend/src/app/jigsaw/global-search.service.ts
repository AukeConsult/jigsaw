import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { LanguageService } from '../core/language.service';
import { GlobalAnswer } from '../models/shared/global-search';

/** The search of everything (`GET /jigsaw-search/global`): what the service finds for some words, in the language that is chosen. What may be found is the service's rule, not the page's. */
@Injectable({ providedIn: 'root' })
export class GlobalSearchService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService).lang;

  find(text: string): Promise<GlobalAnswer> {
    return firstValueFrom(this.http.get<GlobalAnswer>(`${environment.jigsawApi}/jigsaw-search/global`, { params: new HttpParams().set('text', text).set('language', this.language()) }));
  }
}
