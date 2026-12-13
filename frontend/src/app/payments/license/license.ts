import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AppUpdate } from '../../core/app-update';
import { LanguageService } from '../../core/language.service';
import { preferenceSignal } from '../../core/preferences';
import { JigsawUserService } from '../../jigsaw/jigsaw-user.service';
import { AuthService } from '../../logons/auth.service';
import { LICENSE_PRIVATE_PICTURES } from '../../models/shared/account-limits';
import { LicenseCheckout, LicenseOffer, Prices } from '../../models/shared/payment';
import { PaymentsService, mayBuyHere } from '../payments.service';
import { priceText } from '../price-text';
import { StripeElement } from '../stripe-element/stripe-element';

/** How often, and how many times, the service is asked whether a payment is recorded. */
const ASK_EVERY_MS = 2000;
const ASK_TIMES = 15;

/**
 * The page of the route `/play/license`: **the full license of the account that plays**, paid once. It says what the license gives and what it costs, and where the account stands
 * (`LicenseState`): it has it, needs none, needs a login first (Buy leads to the account page and back here), or can buy it. The currency chosen is kept on the device.
 * After paying it waits until the service says that the account has the license; only Stripe's word counts, never the page's own. While a payment is under way the app is not loaded again.
 */
@Component({
  selector: 'app-license',
  imports: [TranslocoDirective, RouterLink, StripeElement],
  providers: [provideTranslocoScope('payments')],
  host: { class: 'd-block' },
  templateUrl: './license.html',
})
export class LicensePage {
  private readonly payments = inject(PaymentsService);
  private readonly users = inject(JigsawUserService);
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly updates = inject(AppUpdate);

  protected readonly privatePictures = LICENSE_PRIVATE_PICTURES;
  protected readonly buyHere = mayBuyHere();
  protected readonly offer = signal<LicenseOffer | null>(null);
  /** the license could not be looked up */
  protected readonly failed = signal(false);
  /** the payment that is open, with Stripe's form */
  protected readonly checkout = signal<LicenseCheckout | null>(null);
  protected readonly starting = signal(false);
  /** after paying: waiting to hear that it is recorded, or it takes longer than the page waits */
  protected readonly waiting = signal<'no' | 'asking' | 'long'>('no');
  protected readonly note = signal<'' | 'notStarted' | 'notPaid'>('');
  private readonly ready = signal(false);

  private readonly chosen = preferenceSignal('jigsaw.licenseCurrency', '', (v): v is string => typeof v === 'string');
  /** the price in the currency that is chosen, else in the one of the account's country */
  protected readonly price = computed(() => Prices.first(this.offer()?.prices ?? [], this.chosen() || this.language.currencyOf(this.users.user()?.country)));

  private release: (() => void) | null = null;
  private gone = false;

  constructor() {
    // back from the page of a bank (Stripe says in the address how it went): taken out of the address, so it is not read again
    const back = inject(ActivatedRoute).snapshot.queryParamMap.get('redirect_status');
    if (back) void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    // read again when another account plays (the id: a save of the account must not close Stripe's form)
    const accountId = computed(() => this.users.acting()?.id ?? null);
    effect(() => {
      const account = accountId();
      if (this.ready()) untracked(() => void this.read(account));
    });
    void this.start(back);
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.close();
    });
  }

  private async start(back: string | null): Promise<void> {
    try {
      await this.auth.ready;
      await this.users.load();
    } catch {
      /* looked up as for nobody */
    }
    this.ready.set(true);
    if (back === 'succeeded' || back === 'processing') await this.confirm();
    else if (back) this.note.set('notPaid');
  }

  private async read(account: string | null): Promise<void> {
    this.failed.set(false);
    this.close();
    try {
      this.offer.set(await this.payments.offer(account));
    } catch {
      this.failed.set(true);
    }
  }

  protected again(): void {
    this.waiting.set('no');
    void this.read(this.users.acting()?.id ?? null);
  }

  protected money(amount: number, currency: string): string {
    return priceText(amount, currency, this.language.lang());
  }

  protected day(at: number): string {
    return new Intl.DateTimeFormat(this.language.lang(), { dateStyle: 'long' }).format(at);
  }

  protected choose(currency: string): void {
    this.close();
    this.chosen.set(currency);
  }

  /** Buy: somebody without a login logs on first and comes back; else the payment is started and Stripe's form opens. */
  protected async buy(): Promise<void> {
    if (this.offer()?.state === 'login') return void (await this.router.navigate(['/play/account'], { queryParams: { next: '/play/license', lock: 1 } }));
    const price = this.price();
    if (!price) return;
    this.starting.set(true);
    this.note.set('');
    try {
      const checkout = await this.payments.start(price.currency);
      if (this.gone) return;
      this.release ??= this.updates.hold();
      this.checkout.set(checkout);
    } catch {
      this.note.set('notStarted');
      void this.read(this.users.acting()?.id ?? null); // refused, maybe for a payment that is being processed: the page shows that
    } finally {
      this.starting.set(false);
    }
  }

  /** no payment is under way any more */
  protected close(): void {
    this.checkout.set(null);
    this.release?.();
    this.release = null;
  }

  /** Stripe has taken the payment: asks until the account has the license. */
  protected async confirm(): Promise<void> {
    this.waiting.set('asking');
    this.checkout.set(null);
    for (let i = 0; i < ASK_TIMES && !this.gone; i++) {
      try {
        const offer = await this.payments.offer(this.users.acting()?.id ?? null);
        this.offer.set(offer);
        if (offer.state === 'licensed') break;
      } catch {
        /* asked again */
      }
      await new Promise((done) => setTimeout(done, ASK_EVERY_MS));
    }
    this.close();
    this.waiting.set(this.offer()?.state === 'licensed' ? 'no' : 'long');
  }
}
