import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, computed, effect, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { tr, translationsLoaded } from '../core/i18n';
import { LanguageService } from '../core/language.service';
import { ContinentOf, Located, Locations } from '../models/shared/location';
import { PhotoPosition } from '../models/shared/photo-position';
import { WorldMap, WorldMapData } from '../models/shared/world-map';
import { JigsawService } from './jigsaw.service';

/** how much of a photo's file is read for where it was taken: what a camera says is at its start */
const PHOTO_HEAD_BYTES = 256 * 1024;

/** the continents in English, until the texts have come (not every browser has names for them: `location.continents`) */
const CONTINENT_NAMES: Record<string, string> = { '150': 'Europe', '142': 'Asia', '002': 'Africa', '003': 'North America', '005': 'South America', '009': 'Oceania', AQ: 'Antarctica' };

/**
 * What the app needs to say where something is from: the names of countries (from the browser) and of continents (the app's own texts), in the language shown, which continent a country is in (the service says), the places that are
 * used already, finding a typed place and the map of the countries, which is read from the service only when it is needed.
 */
@Injectable({ providedIn: 'root' })
export class LocationService {
  private readonly http = inject(HttpClient);
  private readonly languages = inject(LanguageService);
  private readonly jigsaws = inject(JigsawService);
  private map: Promise<WorldMapData> | undefined;
  private readonly loaded = translationsLoaded();

  constructor() {
    // the names of the continents are wanted also where nothing else of these texts is shown (the badge of a tile)
    const transloco = inject(TranslocoService);
    effect(() => void transloco.load(`location/${this.languages.lang()}`).subscribe());
  }

  private readonly names = computed(() => {
    try {
      return new Intl.DisplayNames([this.languages.lang()], { type: 'region' });
    } catch {
      return null; // an old browser: the code is shown instead of the name
    }
  });

  private readonly continents = computed(() => new Map(this.languages.countries().map((c) => [c.code, c.continent])));

  /** every country with its name in the language shown, by name */
  readonly countries = computed(() => this.languages.namedCountries().filter((c) => !Locations.isContinent(c.code)));

  readonly continentOf: ContinentOf = (code) => this.continents().get(code);

  /** The name of a country or a continent. */
  name(code: string): string {
    const continent = CONTINENT_NAMES[code];
    if (!continent) return this.names()?.of(code) ?? code;
    this.loaded(); // (read again when the texts arrive)
    return tr(`location.continents.${code}`, continent);
  }

  /** "Lofoten, Norway", or only the country; '' when there is none. */
  label({ location, place }: Located): string {
    if (!location) return '';
    return place ? `${place}, ${this.name(location)}` : this.name(location);
  }

  /** The map of the countries, read once. */
  outlines(): Promise<WorldMapData> {
    this.map ??= firstValueFrom(this.http.get<WorldMapData>(`${environment.jigsawApi}/jigsaw-map`)).catch((error: unknown) => {
      this.map = undefined; // asked again the next time
      throw error;
    });
    return this.map;
  }

  /**
   * Where a photo was taken, when its file says so: the country (looked up in the map, on the device) and roughly the point. null when it does not say, or nothing can be told. Read it from the file as it was
   * chosen: a picture that is redrawn says nothing.
   */
  async fromPhoto(file: Blob): Promise<Located | null> {
    try {
      const point = PhotoPosition.read(await file.slice(0, PHOTO_HEAD_BYTES).arrayBuffer());
      if (!point) return null;
      const location = WorldMap.countryAt(await this.outlines(), point);
      return location ? { location, point } : null;
    } catch {
      return null;
    }
  }

  /** The places that pictures everybody sees have, as keys (`NO/Lofoten`). */
  async places(): Promise<string[]> {
    try {
      const facets = await this.jigsaws.facets({ sort: 'new', limit: 1 });
      return Object.keys(facets.locations ?? {}).filter((key) => key.includes('/'));
    } catch {
      return [];
    }
  }

  /** Where a typed text is, as the AI says (nothing when it names no place). Throws when it cannot be asked. */
  locate(text: string): Promise<Located> {
    return firstValueFrom(this.http.post<Located>(`${environment.jigsawApi}/jigsaw-locate`, { text }, { params: new HttpParams() }));
  }
}
