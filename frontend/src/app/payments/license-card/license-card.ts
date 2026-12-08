import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../core/language.service';
import { LicenseOffer } from '../../models/shared/payment';
import { PaymentsService, mayOffer } from '../payments.service';

/** The full license on the account page: that the account has it, or the way to it. Nothing while it cannot be bought, or for an account that needs none. */
@Component({
  selector: 'app-license-card',
  imports: [TranslocoDirective, RouterLink],
  providers: [provideTranslocoScope('payments')],
  host: { class: 'd-block' },
  template: `
    @if (shown(); as o) {
      <div class="card card-body mt-2" *transloco="let t">
        <h2 class="h6 d-flex align-items-center gap-2 mb-1"><i class="bi bi-patch-check" aria-hidden="true"></i>{{ t('payments.title') || 'Full license' }}</h2>
        <p class="text-body-secondary mb-2">
          @if (o.state === 'licensed') {
            {{ o.boughtAt ? (t('payments.licensedSince', { date: day(o.boughtAt) }) || 'This account has the full license, since ' + day(o.boughtAt) + '.') : (t('payments.licensed') || 'This account has the full license.') }}
          } @else {
            {{ t('payments.cardNote') || 'More private pictures, and a picture a day on the home page. You pay once.' }}
          }
        </p>
        <a class="btn btn-sm btn-outline-primary align-self-start" routerLink="/play/license">{{ t('payments.toLicense') || 'See the full license' }} <i class="bi bi-arrow-right" aria-hidden="true"></i></a>
      </div>
    }
  `,
})
export class LicenseCard {
  /** the account that plays */
  readonly account = input.required<string>();
  /** whether it needs a login: where it stands changes with that */
  readonly locked = input(false);

  private readonly payments = inject(PaymentsService);
  private readonly language = inject(LanguageService);
  private readonly offer = signal<LicenseOffer | null>(null);
  protected readonly shown = computed(() => {
    const offer = this.offer();
    return offer && (offer.state === 'licensed' || mayOffer(offer)) ? offer : null;
  });

  constructor() {
    effect(() => {
      const account = this.account();
      this.locked();
      untracked(() => void this.read(account));
    });
  }

  private async read(account: string): Promise<void> {
    this.offer.set(null);
    try {
      const offer = await this.payments.offer(account);
      if (account === this.account()) this.offer.set(offer);
    } catch {
      /* no card */
    }
  }

  protected day(at: number): string {
    return new Intl.DateTimeFormat(this.language.lang(), { dateStyle: 'long' }).format(at);
  }
}
