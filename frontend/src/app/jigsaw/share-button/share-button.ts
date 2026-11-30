import { Component, ElementRef, HostListener, effect, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ShareLinks } from '../share-link';

/**
 * The Share button: it shares the page the person is on, or the address it is given. It opens the share dialog of the device, the one each system has
 * (Android, iPhone and iPad, Mac, Windows), where the browser has it; a browser without it gets a short list: copy the link, Facebook, X, WhatsApp, e-mail. Nothing is sent anywhere until the person chooses.
 */
@Component({
  selector: 'app-share-button',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawShell')],
  templateUrl: './share-button.html',
  host: { class: 'position-relative' },
})
export class ShareButton {
  private readonly router = inject(Router);

  /** what is shared instead of the page the person is on (empty: the page) */
  readonly url = input('');
  /** the address is made when the button is pressed, in place of `url` (it has to be asked for first) */
  readonly address = input<(() => Promise<string>) | null>(null);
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

  protected readonly open = signal(false);
  protected readonly copied = signal(false);
  /** where the list starts: just under the button, or just over it when the menu is at the bottom of the screen (fixed to the window, so always in view) */
  protected readonly listTop = signal<number | null>(48);
  protected readonly listBottom = signal<number | null>(null);
  protected services: ReturnType<typeof ShareLinks.services> = [];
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
    const make = this.address();
    const { title } = this.page();
    const url = make ? await make() : this.page().url; // (a browser that then no longer lets the dialog open gets the list below)
    this.sending = url;
    // the share dialog of the device is used wherever the browser has one (Android, iPhone and iPad, Mac with Safari, Windows with Edge or Chrome): the apps and the people the person
    // already shares with. Only a browser without it (for example Firefox on a computer) gets the short list below.
    const data = { title, url, ...(this.words() ? { text: this.words() } : {}) };
    if (typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return; // the person closed the dialog
        // the dialog could not be opened: the list is the way left
      }
    }
    const at = button.getBoundingClientRect();
    const below = at.top < window.innerHeight / 2;
    this.listTop.set(below ? Math.round(at.bottom) + 4 : null);
    this.listBottom.set(below ? null : Math.round(window.innerHeight - at.top) + 4);
    this.services = ShareLinks.services(url, this.words() || title);
    this.copied.set(false);
    this.open.update((now) => !now);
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
