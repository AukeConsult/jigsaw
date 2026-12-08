import { Injectable, computed, inject, signal } from '@angular/core';
import { JigsawUserService } from '../jigsaw/jigsaw-user.service';
import { LicenseOffer } from '../models/shared/payment';
import { PaymentsService } from './payments.service';

/**
 * **The license of the account that plays**, as the pages that have its limits need it (the picture limit, who sees a picture, My pictures). Nothing is read by itself: a page calls `refresh()` when it
 * is shown, and again after something that may have used the license's turn to make a picture public. Until it is read the account counts as having none: the API says what it allows anyway.
 */
@Injectable({ providedIn: 'root' })
export class AccountLicense {
  private readonly payments = inject(PaymentsService);
  private readonly users = inject(JigsawUserService);
  private readonly read = signal<{ account: string | null; offer: LicenseOffer } | null>(null);
  private asked = 0;

  /** what was read, while it is of the account that plays */
  readonly offer = computed(() => {
    const read = this.read();
    return read && read.account === (this.users.acting()?.id ?? null) ? read.offer : null;
  });
  readonly licensed = computed(() => this.offer()?.state === 'licensed');
  /** it has the license, and its turn of the day is free */
  readonly mayPublish = computed(() => this.licensed() && !this.offer()?.publishAgainAt);

  async refresh(): Promise<void> {
    const account = this.users.acting()?.id ?? null;
    const ask = ++this.asked;
    try {
      const offer = await this.payments.offer(account);
      if (ask === this.asked) this.read.set({ account, offer }); // the last one asked for is the one kept
    } catch {
      /* what was read before stays */
    }
  }
}
