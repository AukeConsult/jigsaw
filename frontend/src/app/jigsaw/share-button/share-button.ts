import { Component, ElementRef, HostListener, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { platformOf } from '../../core/platform';
import { PopList } from '../../core/pop-list';
import { forgetPreference, readPreference, writePreference } from '../../core/preferences';
import { ShareAfterLogin, ShareWish } from '../../models/shared/share-after-login';
import { HaveAccount } from '../../../play/components/have-account/have-account';
import { LogonLanding } from '../../logons/logon-landing';
import { ShareLinks } from '../share-link';

/** where a button notes that it sent the person to the sign-in page, on the device (the emailed link opens in another tab) */
const WISH_KEY = 'jigsaw.shareAfterLogin';
const isWishOrNone = (value: unknown): value is ShareWish | null => value === null || ShareAfterLogin.isWish(value);

/**
 * The Share button: it shares the page the person is on, or the address it is given. A phone or tablet opens its own share dialog. A computer gets a short list (copy the link, Facebook, Messenger, Google Chat, X, WhatsApp, e-mail), since its dialog
 * seldom has Facebook, with More for that dialog where the browser has one. A phone whose browser has no dialog gets the list too. Nothing is sent anywhere until the person chooses.
 * **For an account without a name (`needsAccount`) the press opens, in the same place, the question that makes the account** (`play-have-account`, the same dialogs as everywhere, **without Continue anonymously**: an account without a name shares nothing): the button asks for what it needs
 * where it is needed, and is the ordinary Share button once the account has its name. **When the account is made or chosen right there, the share follows at once** (the list, or the device's dialog), with no second press: it waits only for what is sent to be known (the key of a private picture comes a moment later). **The same after the sign-in page**: before it leaves, the button notes on the device that it was pressed
 * (`ShareAfterLogin`), and the same button on the page the sign-in comes back to opens the share as soon as the account has its name.
 */
@Component({
  selector: 'app-share-button',
  imports: [TranslocoDirective, HaveAccount],
  providers: [provideTranslocoScope('jigsawShell')],
  templateUrl: './share-button.html',
  host: { class: 'position-relative' },
})
export class ShareButton {
  private readonly router = inject(Router);
  private readonly landing = inject(LogonLanding);

  /** what is shared instead of the page the person is on (empty: the page) */
  readonly url = input('');
  /** the name of what is shared (empty: the title of the page) */
  readonly name = input('');
  /** a few words sent with the address, where the way of sharing takes words (empty: none) */
  readonly words = input('');
  /** the button lies on a picture: it is the small see-through one (`btn-overlay`) */
  readonly onPicture = input(false);
  /** the id of what is shared, where a page has several of these buttons: the one that asked for a sign-in is then the one that goes on */
  readonly subject = input('');
  /** what the button says and its icon, where it is not Share (empty: Share) */
  readonly label = input('');
  readonly icon = input('bi-share');
  /** it looks like the actions of a row or card (`link-action`) */
  readonly asLink = input(false);
  /** the classes of the button where the place gives it its look (empty: as the other inputs say) */
  readonly look = input('');
  /** the button is an entry of a menu: the classes of the frame round its icon, which gives the icons of a menu one width (empty: no entry of a menu). It then has no look of a button, and its list opens beside it */
  readonly iconBox = input('');
  /** the classes of its words, where it is an entry of a menu */
  readonly wordClass = input('');
  /** only the icon is shown (the words are the tooltip) */
  readonly iconOnly = input(false);
  /** the account has no name, so it shares nothing yet: the press asks to make an account instead */
  readonly needsAccount = input(false);

  protected readonly open = signal(false);
  protected readonly copied = signal(false);
  protected services: ReturnType<typeof ShareLinks.services> = [];
  /** what More hands to the computer's own share dialog (null: the list has no More) */
  protected readonly more = signal<ShareData | null>(null);
  /** the address of the last press: what Copy link copies */
  private sending = '';

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  /** where the list is shown, by the button */
  protected readonly at = new PopList(this.list);

  constructor() {
    // an account was made or chosen in the question, here or on the sign-in page: as soon as it has a name and there is something to send, the share opens, so the button is not pressed twice
    effect(() => {
      const back = ShareAfterLogin.isFor(this.wish, this.router.url, this.button());
      if (!(this.afterAccount() || back) || this.needsAccount() || !this.url()) return;
      untracked(() => {
        this.afterAccount.set(false);
        if (back) {
          this.wish = null;
          forgetPreference(WISH_KEY);
        }
        const button = this.host.nativeElement.querySelector<HTMLElement>('.share-trigger');
        if (button) void this.share(button);
      });
    });
  }

  /** the question was answered here (an account was made or chosen): the share goes on by itself */
  private readonly afterAccount = signal(false);
  /** what a button of this page noted before the sign-in page (null: nothing, or it ran out); the button it was for takes it once */
  private wish: ShareWish | null = readPreference(WISH_KEY, null, isWishOrNone);

  /** The account is made or chosen in the question: the list of the question closes, and the share follows. */
  protected accountMade(): void {
    this.open.set(false);
    this.afterAccount.set(true);
  }

  /** this button, as a wish names it */
  private button(): string {
    return `${this.label()} ${this.subject()}`.trim();
  }

  private page(): { url: string; title: string } {
    return { url: this.url() || window.location.origin + this.router.url.split(/[?#]/)[0], title: this.name() || document.title || "Karin's jigsaw" };
  }

  /** The way of the question that needs a sign-in: to the sign-in page, and back to this page when it is done, where the share goes on (`ShareAfterLogin`). */
  protected toLogin(how: 'login' | 'signup'): Promise<void> {
    writePreference(WISH_KEY, ShareAfterLogin.wish(this.router.url, this.button()));
    return this.landing.toLogin(how, { next: this.router.url });
  }

  protected async press(event: MouseEvent): Promise<void> {
    const button = event.currentTarget as HTMLElement; // (the event has no button any more once something has been waited for)
    if (this.needsAccount()) {
      this.at.place(button, !!this.iconBox());
      this.open.update((now) => !now);
      return;
    }
    await this.share(button);
  }

  /** The share itself: the device's own dialog on a phone or tablet, else the list under the button. */
  private async share(button: HTMLElement): Promise<void> {
    const { title, url } = this.page();
    this.sending = url;
    const data = { title, url, ...(this.words() ? { text: this.words() } : {}) };
    const dialog = typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare(data));
    // on a phone or tablet the device's own dialog has the apps and the people the person already shares with
    const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
    const handheld = platform === 'android' || platform === 'ios';
    if (handheld && dialog && (await this.fromDevice(data))) return;
    this.more.set(!handheld && dialog ? data : null);
    this.at.place(button, !!this.iconBox());
    this.services = ShareLinks.services(url, this.words() || title, handheld);
    this.copied.set(false);
    this.open.update((now) => !now);
  }

  protected async pressMore(data: ShareData): Promise<void> {
    this.open.set(false);
    if (await this.fromDevice(data)) return;
    this.more.set(null);
    this.open.set(true);
  }

  /** The device's own share dialog; false when it could not be opened, and the list is then the way left (closing it is the person's choice, not a failure). */
  private async fromDevice(data: ShareData): Promise<boolean> {
    try {
      await navigator.share(data);
      return true;
    } catch (err) {
      return err instanceof DOMException && err.name === 'AbortError';
    }
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.sending);
      this.copied.set(true);
    } catch {
      /* no clipboard: the address is in the address bar */
    }
  }

  /** a click anywhere else closes the list */
  @HostListener('document:click', ['$event'])
  closeList(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node | null)) this.open.set(false); // (a press on another share button closes this one too)
  }
}
