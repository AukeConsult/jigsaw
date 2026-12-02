import { Component, ElementRef, HostListener, effect, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { platformOf } from '../../core/platform';
import { NameAccount } from '../../../play/components/name-account/name-account';
import { ShareLinks } from '../share-link';

/**
 * The Share button: it shares the page the person is on, or the address it is given. A phone or tablet opens its own share dialog. A computer gets a short list (copy the link, Facebook, Messenger, Google Chat, X, WhatsApp, e-mail), since its dialog
 * seldom has Facebook, with More for that dialog where the browser has one. A phone whose browser has no dialog gets the list too. Nothing is sent anywhere until the person chooses.
 * **For an account without a name (`needsAccount`) the press opens, in the same place, the form that makes the account** (`play-name-account`): such an account shares nothing, so the button asks for what it needs
 * where it is needed, and is the ordinary Share button once the account has its name.
 */
@Component({
  selector: 'app-share-button',
  imports: [TranslocoDirective, NameAccount],
  providers: [provideTranslocoScope('jigsawShell')],
  templateUrl: './share-button.html',
  host: { class: 'position-relative' },
})
export class ShareButton {
  private readonly router = inject(Router);

  /** what is shared instead of the page the person is on (empty: the page) */
  readonly url = input('');
  /** the name of what is shared (empty: the title of the page) */
  readonly name = input('');
  /** a few words sent with the address, where the way of sharing takes words (empty: none) */
  readonly words = input('');
  /** the button lies on a picture: it is the small see-through one (`btn-overlay`) */
  readonly onPicture = input(false);
  /** what the button says and its icon, where it is not Share (empty: Share) */
  readonly label = input('');
  readonly icon = input('bi-share');
  /** it looks like the actions of a row or card (`link-action`) */
  readonly asLink = input(false);
  /** only the icon is shown (the words are the tooltip) */
  readonly iconOnly = input(false);
  /** the account has no name, so it shares nothing yet: the press asks to make an account instead */
  readonly needsAccount = input(false);

  protected readonly open = signal(false);
  protected readonly copied = signal(false);
  /** where the list starts: just under the button, or just over it when the menu is at the bottom of the screen (fixed to the window, so always in view) */
  protected readonly listTop = signal<number | null>(48);
  protected readonly listBottom = signal<number | null>(null);
  protected services: ReturnType<typeof ShareLinks.services> = [];
  /** what More hands to the computer's own share dialog (null: the list has no More) */
  protected readonly more = signal<ShareData | null>(null);
  /** the address of the last press: what Copy link copies */
  private sending = '';

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  constructor() {
    // the list is shown over the whole page (the top layer): in a row or a card, or a band that scrolls, it would else be cut, covered or put in the wrong place
    effect(() => this.list()?.nativeElement.showPopover?.());
  }

  private page(): { url: string; title: string } {
    return { url: this.url() || window.location.origin + this.router.url.split(/[?#]/)[0], title: this.name() || document.title || "Karin's jigsaw" };
  }

  protected async press(event: MouseEvent): Promise<void> {
    const button = event.currentTarget as HTMLElement; // (the event has no button any more once something has been waited for)
    if (this.needsAccount()) {
      this.place(button);
      this.open.update((now) => !now);
      return;
    }
    const { title, url } = this.page();
    this.sending = url;
    const data = { title, url, ...(this.words() ? { text: this.words() } : {}) };
    const dialog = typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare(data));
    // on a phone or tablet the device's own dialog has the apps and the people the person already shares with
    const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
    const handheld = platform === 'android' || platform === 'ios';
    if (handheld && dialog && (await this.fromDevice(data))) return;
    this.more.set(!handheld && dialog ? data : null);
    this.place(button);
    this.services = ShareLinks.services(url, this.words() || title, handheld);
    this.copied.set(false);
    this.open.update((now) => !now);
  }

  /** where the list starts: just under the button, or just over it when the button is in the lower half of the window */
  private place(button: HTMLElement): void {
    const at = button.getBoundingClientRect();
    const below = at.top < window.innerHeight / 2;
    this.listTop.set(below ? Math.round(at.bottom) + 4 : null);
    this.listBottom.set(below ? null : Math.round(window.innerHeight - at.top) + 4);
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
