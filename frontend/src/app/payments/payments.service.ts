// **Everything the pages do with money is in this folder** (the service's part is `functions/src/payments/`, the rules are the model's, `models/shared/payment.ts`). `docs/guide/payments.md`.

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { isNative, platformOf } from '../core/platform';
import { LicenseCheckout, LicenseOffer } from '../models/shared/payment';

/** Whether the license may be sold here. Not in the iPhone app: Apple does not let an app sell what is used in it with any payment but Apple's own. */
export const mayBuyHere = (win: Window = window): boolean => !(isNative(win) && platformOf(win.navigator.userAgent, win.navigator.maxTouchPoints) === 'ios');

/** Whether the way to the license is shown: it can be bought now, here, by this account (or once it has logged on). */
export const mayOffer = (offer: LicenseOffer): boolean => offer.enabled && (offer.state === 'buy' || offer.state === 'login') && mayBuyHere();

/** The full license of an account (`/jigsaw/api/payments`). The page never says that something is paid: it asks, and the service knows from Stripe. */
@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.jigsawApi}/payments/license`;

  /** What it costs and where the account stands. `account`: the one that acts; none is nobody (also when the account that was chosen is locked and nobody is logged on). */
  offer(account: string | null): Promise<LicenseOffer> {
    return firstValueFrom(this.http.get<LicenseOffer>(this.base, { headers: { 'X-Jigsaw-User': account ?? '' } }));
  }

  /** starts a payment in this currency, for the account that plays */
  start(currency: string): Promise<LicenseCheckout> {
    return firstValueFrom(this.http.post<LicenseCheckout>(`${this.base}/intent`, { currency }));
  }
}
