import { Component, computed, inject, input } from '@angular/core';
import { LocationService } from '../location.service';

/** Where a picture or a package is from, as a small badge with a pin (nothing when it does not say). */
@Component({
  selector: 'app-location-tags',
  template: `@if (label(); as text) {
    <span class="d-flex flex-wrap gap-1 my-1"><span class="badge text-bg-light border fw-normal text-nowrap"><i class="bi bi-geo-alt me-1" aria-hidden="true"></i>{{ text }}</span></span>
  }`,
})
export class LocationTags {
  private readonly locations = inject(LocationService);

  readonly location = input<string | undefined>(undefined);
  readonly place = input<string | undefined>(undefined);
  readonly spot = input<string | undefined>(undefined);

  protected readonly label = computed(() => this.locations.label({ location: this.location(), place: this.place(), spot: this.spot() }));
}
