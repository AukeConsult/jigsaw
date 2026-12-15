import { Component, computed, inject, input, model } from '@angular/core';
import { tr } from '../../core/i18n';
import { LocationService } from '../location.service';

/** Where a picture or a package is from, as a small badge with a pin (nothing when it does not say). A long place goes on to a second line, so it stays inside a narrow tile and is still read whole. With `pressable` it is a button that opens and closes what shows the place (`open`). */
@Component({
  selector: 'app-location-tags',
  template: `@if (label(); as text) {
    <span class="d-flex flex-wrap gap-1 my-1">@if (pressable()) {
      <button type="button" class="badge bg-light text-primary text-decoration-underline border fw-normal text-wrap text-break text-start lh-sm mw-100" [title]="map()" [attr.aria-expanded]="open()" (click)="open.set(!open())"><i class="bi bi-geo-alt me-1" aria-hidden="true"></i>{{ text }}</button>
    } @else {
      <span class="badge text-bg-light border fw-normal text-wrap text-break text-start lh-sm mw-100"><i class="bi bi-geo-alt me-1" aria-hidden="true"></i>{{ text }}</span>
    }</span>
  }`,
})
export class LocationTags {
  private readonly locations = inject(LocationService);

  readonly location = input<string | undefined>(undefined);
  readonly place = input<string | undefined>(undefined);
  readonly spot = input<string | undefined>(undefined);

  readonly pressable = input(false);
  readonly open = model(false);

  protected map(): string {
    return tr('location.map', 'Map');
  }

  protected readonly label = computed(() => this.locations.label({ location: this.location(), place: this.place(), spot: this.spot() }));
}
