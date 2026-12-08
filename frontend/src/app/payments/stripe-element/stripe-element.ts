import { Component, DestroyRef, ElementRef, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import type { Stripe, StripeElementLocale, StripeElements } from '@stripe/stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';
import { LanguageService } from '../../core/language.service';
import { cssVar } from '../../core/theme';
import { LicenseCheckout } from '../../models/shared/payment';

/**
 * Stripe's own form for one payment, with the button that pays. The card is typed into Stripe's frame: the app never sees it. Stripe's script is loaded only when this is shown.
 * `paid` says that Stripe took the payment, not that it is recorded: the service says that. A bank that wants its own page sends the person there and back to the page this is on.
 */
@Component({
  selector: 'app-stripe-element',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('payments')],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2" *transloco="let t">
      <div #form></div>
      @if (state() === 'loading') {
        <div class="text-body-secondary" role="status">{{ t('payments.formLoading') || 'Loading the payment form…' }}</div>
      }
      @if (state() === 'broken') {
        <div class="alert alert-warning py-2 small mb-0" role="alert">{{ t('payments.formFailed') || 'The payment form could not be loaded. Try again in a while.' }}</div>
      } @else if (error()) {
        <div class="alert alert-warning py-2 small mb-0" role="alert">{{ error() }}</div>
      }
      <div class="toolbar">
        <button type="button" class="btn btn-primary" [disabled]="state() !== 'ready'" (click)="pay()">{{ label() }}</button>
        <button type="button" class="link-action" [disabled]="state() === 'paying'" (click)="cancelled.emit()">{{ t('payments.cancel') || 'Cancel' }}</button>
      </div>
    </div>
  `,
})
export class StripeElement {
  readonly checkout = input.required<LicenseCheckout>();
  /** the words of the button that pays */
  readonly label = input.required<string>();
  readonly paid = output<void>();
  readonly cancelled = output<void>();

  private readonly language = inject(LanguageService);
  private readonly holder = viewChild<ElementRef<HTMLElement>>('form');
  protected readonly state = signal<'loading' | 'ready' | 'paying' | 'broken'>('loading');
  /** what Stripe says is wrong, in the language of the app */
  protected readonly error = signal('');
  private stripe: Stripe | null = null;
  private elements: StripeElements | null = null;
  private mounted = false;
  private gone = false;

  constructor() {
    // the place of the form is there once the words are read
    effect(() => {
      const place = this.holder()?.nativeElement;
      if (!place || this.mounted) return;
      this.mounted = true;
      untracked(() => void this.mount(place));
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.elements?.getElement('payment')?.destroy();
    });
  }

  private async mount(place: HTMLElement): Promise<void> {
    try {
      const { clientSecret, publishableKey } = this.checkout();
      this.stripe = await loadStripe(publishableKey);
      if (this.gone) return;
      if (!this.stripe) throw new Error('Stripe could not be loaded');
      const primary = cssVar('--bs-primary');
      this.elements = this.stripe.elements({ clientSecret, locale: this.language.lang() as StripeElementLocale, appearance: { theme: 'stripe', variables: primary ? { colorPrimary: primary } : {} } });
      const form = this.elements.create('payment');
      form.on('ready', () => this.state.set('ready'));
      form.on('loaderror', () => this.state.set('broken'));
      form.mount(place);
    } catch {
      this.state.set('broken');
    }
  }

  protected async pay(): Promise<void> {
    if (!this.stripe || !this.elements) return;
    this.state.set('paying');
    this.error.set('');
    const { error } = await this.stripe.confirmPayment({ elements: this.elements, confirmParams: { return_url: window.location.origin + window.location.pathname }, redirect: 'if_required' });
    if (!error) return this.paid.emit();
    this.error.set(error.message ?? '');
    this.state.set('ready');
  }
}
