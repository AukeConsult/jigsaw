import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { Translations } from '../models/shared/jigsaw-texts';
import { JigsawChange } from '../models/shared/field-change';
import { JigsawInput, JigsawSpec } from '../models/shared/jigsaw-settings';
import { FilterKind } from '../models/shared/jigsaw-kind';
import { MotiveLevel } from '../models/shared/motive';
import { Difficulty, JigsawFacets, JigsawSearch, MineAnswer, MineShown, SearchSort, SizeClass } from '../models/shared/jigsaw-search';
import { Around } from '../models/shared/location';
import { ApiCollection } from '../core/api-collection';
import { Classification } from '../models/shared/classification';

/** What is looked for: a field that is null or left out does not narrow the search. */
export interface JigsawSearchRequest {
  /** the page of one account (`/play/<alias>/…`): its front page and public pictures and packages alone */
  account?: string | null;
  kinds?: FilterKind[] | null;
  categories?: string[] | null;
  /** countries, continents and places (`Locations`) */
  locations?: string[] | null;
  /** a circle searched in, instead of places */
  around?: Around | null;
  sizes?: SizeClass[] | null;
  difficulties?: Difficulty[] | null;
  motives?: MotiveLevel[] | null;
  languages?: string[] | null;
  owners?: string[] | null;
  favorites?: true | null;
  solved?: true | null;
  text?: string | null;
  /** the home page only: the seed the order is shaken by (`HomeShake`) */
  seed?: number | null;
  sort?: SearchSort;
  limit?: number;
  page?: number;
}

/** The saved jigsaw pages (collection `jigsaw`, through the API): jigsaws like the others, kept in their own collection. */
@Injectable({ providedIn: 'root' })
export class JigsawService extends ApiCollection<JigsawInput, JigsawSpec> {
  private readonly client = inject(HttpClient);

  constructor() {
    super(inject(HttpClient), `${environment.jigsawApi}/jigsaw`);
  }

  /**
   * A page of the jigsaws of one user, also the private and the hidden ones, for the page where the user looks after them: with words, who sees them, an order and the page asked for;
   * with how many there are for each choice of who sees them. Only the user can ask for their own (the header says who asks).
   */
  mineSearch(userId: string, query: { text?: string; sort: SearchSort; visibility?: MineShown; favorites?: true; solved?: true; limit: number; page: number; movable?: 1 }): Promise<MineAnswer> {
    return firstValueFrom(this.client.get<MineAnswer>(`${environment.jigsawApi}/jigsaw-search/mine`, { params: this.params(query as JigsawSearchRequest), headers: { 'X-Jigsaw-User': userId } }));
  }

  /** The question as the parameters of an address: a list is written with commas, and what is null or left out is not there. */
  private params(request: JigsawSearchRequest): HttpParams {
    let params = new HttpParams();
    for (const [name, value] of Object.entries(request)) if (value !== null && value !== undefined) params = params.set(name, JigsawSearch.param(value));
    return params;
  }

  /** How many jigsaws there are for each choice of the filter, with the rest of it kept (and how many match all of it): what is shown beside each tick. */
  facets(request: JigsawSearchRequest): Promise<JigsawFacets> {
    return firstValueFrom(this.client.get<JigsawFacets>(`${environment.jigsawApi}/jigsaw-search/facets`, { params: this.params(request) }));
  }

  /**
   * The AI looks at the picture of the jigsaw and says its categories and a name (in the base language of the picture; never a description). With `apply` they are also put on the
   * jigsaw. Only the owner may. Throws when the AI cannot be asked or fails (the error says why).
   */
  classify(id: string, apply = false): Promise<Classification & { applied: boolean }> {
    const params = apply ? new HttpParams().set('apply', 'true') : new HttpParams();
    return firstValueFrom(this.client.post<Classification & { applied: boolean }>(`${environment.jigsawApi}/jigsaw/${encodeURIComponent(id)}/classify`, null, { params }));
  }

  /** The name and the description of a jigsaw in every language it lacks: the service makes them from what is saved and keeps them, and gives all of them. */
  async translate(id: string): Promise<Translations> {
    return (await firstValueFrom(this.client.post<{ translations: Translations }>(`${environment.jigsawApi}/jigsaw/${encodeURIComponent(id)}/translate`, null))).translations;
  }

  /** Saves only these fields of a jigsaw, and nothing else of it (`JigsawFieldChange`): the jigsaw as it is then. */
  patch(id: string, change: JigsawChange): Promise<JigsawSpec> {
    return firstValueFrom(this.client.patch<JigsawSpec>(`${environment.jigsawApi}/jigsaw/${encodeURIComponent(id)}`, change));
  }

  /** Deletes a jigsaw for good, with its pieces, picture and all its rounds. Says who asks: only the owner of a jigsaw that has one may. */
  removeAs(id: string, userId: string): Promise<unknown> {
    return firstValueFrom(this.client.delete(`${environment.jigsawApi}/jigsaw/${encodeURIComponent(id)}`, { headers: { 'X-Jigsaw-User': userId } }));
  }

  /** A picture is taken out of its package: it is then in none, and private (`PackageMoves`). */
  takeOutOfPackage(id: string, userId: string): Promise<unknown> {
    return firstValueFrom(this.client.delete(`${environment.jigsawApi}/jigsaw/${encodeURIComponent(id)}/package`, { headers: { 'X-Jigsaw-User': userId } }));
  }

  /** A picture of the user's own that is in no package is moved into this one (`PackageMoves`). */
  moveIntoPackage(id: string, packageId: string, userId: string): Promise<unknown> {
    return firstValueFrom(this.client.put(`${environment.jigsawApi}/jigsaw/${encodeURIComponent(id)}/package`, { packageId }, { headers: { 'X-Jigsaw-User': userId } }));
  }
}
