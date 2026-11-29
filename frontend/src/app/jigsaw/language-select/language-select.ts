import { Component, ElementRef, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LANGUAGES, LanguageService } from '../../core/language.service';
import { JigsawUserService } from '../jigsaw-user.service';

/**
 * The choice of the language of the app: **one row that shows the flag and the name of the language in use, and opens the list of languages one step down**
 * (each with its flag; the one in use is marked). The app is shown in the language at once, and it is kept on the device and as the language of the account that plays (`JigsawUserService.changeLanguage`).
 * The app has it in the menu of the helper: on the account pages for everybody, and on the home page for nobody (a user also has the language in the preferences), and the frames of the admin and of signing in have it in their bar. The host is a row of the list it is in
 * (`list-group-item`), so it can be put in a menu that is a `list-group`. **In a bar** (`inBar` says at which edge of the window the bar is) it is one button of the bar, and its list opens over the page, away from that edge; a press elsewhere closes it.
 * **The list is always whole inside the window**: where it opens and how high it may be is seen as it is opened, and where there is not room for every language it scrolls (a finger on it scrolls it and does not move the menu: the press is kept from it). A floating menu that nearly fills the window has no room for it under itself: there the list lies over the menu.
 */
@Component({
  selector: 'app-language-select',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawShell')],
  host: { class: 'd-block', '[class.list-group-item]': '!inBar()', '[class.p-0]': '!inBar()', '[class.position-relative]': 'inBar()', '[class.position-static]': '!inBar() && open() && fit().classes', '(document:pointerdown)': 'pressedElsewhere($event)' },
  template: `
    <ng-container *transloco="let t">
      @if (inBar()) {
        <button type="button" class="nav-link d-flex align-items-center gap-1" aria-haspopup="menu" [attr.aria-expanded]="open()" [title]="current().name" [attr.aria-label]="(t('jigsawShell.language') || 'Language') + ': ' + current().name" (click)="toggle()">
          <img class="flag" [src]="'flags/' + current().code + '.svg'" alt="" width="24" height="16"><span class="fit-label" [class.menu-label]="wordUnder()">{{ current().name }}</span><i class="bi" [class.bi-chevron-down]="!open()" [class.bi-chevron-up]="open()" aria-hidden="true"></i>
        </button>
        @if (open()) {
          <div class="dropdown-menu show overflow-auto" [class]="fit().classes" [style.max-height.px]="fit().height" role="menu" (pointerdown)="$event.stopPropagation()">
            @for (l of languages; track l.code) {
              <button type="button" class="dropdown-item d-flex align-items-center gap-2" role="menuitemradio" [attr.aria-checked]="l.code === language.lang()" [class.active]="l.code === language.lang()" (click)="choose(l.code)">
                <img class="flag" [src]="'flags/' + l.code + '.svg'" alt="" width="24" height="16">{{ l.name }}
              </button>
            }
          </div>
        }
      } @else {
      <button type="button" class="list-group-item list-group-item-action border-0 rounded-0 d-flex align-items-center gap-2" aria-haspopup="menu" [attr.aria-expanded]="open()" [attr.aria-label]="(t('jigsawShell.language') || 'Language') + ': ' + current().name" (click)="toggle()">
        <img class="flag" [src]="'flags/' + current().code + '.svg'" alt="" width="24" height="16">{{ current().name }}<i class="bi ms-auto" [class.bi-chevron-down]="!open()" [class.bi-chevron-up]="open()" aria-hidden="true"></i>
      </button>
      @if (open()) {
        <div class="overflow-auto" [class]="fit().classes" [style.max-height.px]="fit().height" (pointerdown)="$event.stopPropagation()">
        @for (l of languages; track l.code) {
          <button type="button" class="list-group-item list-group-item-action border-0 rounded-0 d-flex align-items-center gap-2 ps-4" role="menuitemradio" [attr.aria-checked]="l.code === language.lang()" [class.active]="l.code === language.lang()" [attr.aria-label]="(t('jigsawShell.language') || 'Language') + ': ' + l.name" (click)="choose(l.code)">
            <img class="flag" [src]="'flags/' + l.code + '.svg'" alt="" width="24" height="16">{{ l.name }}
          </button>
        }
        </div>
      }
      }
    </ng-container>
  `,
})
export class LanguageSelect {
  protected readonly language = inject(LanguageService);
  private readonly users = inject(JigsawUserService);
  protected readonly languages = LANGUAGES;
  /** it is one button of a bar, not a row of a list: the edge of the window the bar is at */
  readonly inBar = input<'top' | 'bottom' | 'left' | 'right' | null>(null);
  /** the name is under the flag, as the words of the other entries of the app's menu across the top or the bottom are under their icons, and is written like them (`menu-label`); not in the bars of the admin and of signing in */
  readonly wordUnder = input(false);
  /** where the open list lies (its classes; none: where it is in the page) and how high it may be, in pixels */
  protected readonly fit = signal({ classes: '', height: 0 });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** the list of languages is open (one step down) */
  protected readonly open = signal(false);
  protected readonly current = computed(() => LANGUAGES.find((l) => l.code === this.language.lang()) ?? LANGUAGES[0]);

  /** in a bar the list lies over the page: a press outside closes it */
  protected pressedElsewhere(event: Event): void {
    if (this.inBar() && this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  /** The list is opened or closed. */
  protected toggle(): void {
    if (!this.open()) this.fit.set(this.roomForList());
    this.open.set(!this.open());
  }

  /**
   * Where the list goes and how high it may be, so it is whole inside the window. From the button of a bar it opens away from the edge of the bar and **towards the side of the window with the most room** (a button high up
   * opens its list downwards, one low down upwards). In a floating menu the list is part of the menu, which may be no higher than the window; where that leaves it too little, it lies over the menu itself.
   */
  private roomForList(): { classes: string; height: number } {
    const box = this.host.nativeElement.getBoundingClientRect();
    const low = box.top + box.height / 2 > window.innerHeight / 2;
    const across = box.left + box.width / 2 > window.innerWidth / 2 ? 'end-0' : 'start-0';
    const down = low ? 'bottom-0' : 'top-0';
    const upDown = low ? box.bottom : window.innerHeight - box.top;
    const edge = this.inBar();
    const menu = this.host.nativeElement.parentElement?.getBoundingClientRect().height ?? 0;
    const [classes, room] =
      edge === 'top' ? [`top-100 ${across}`, window.innerHeight - box.bottom]
      : edge === 'bottom' ? [`bottom-100 ${across}`, box.top]
      : edge === 'left' ? [`start-100 ${down}`, upDown]
      : edge === 'right' ? [`end-100 ${down}`, upDown]
      : window.innerHeight - menu - 8 >= 120 ? ['', window.innerHeight - menu]
      : ['position-absolute bottom-0 start-0 end-0 z-3 bg-body border-top', menu];
    // (a little room to the edge of the window; never so low that no language is seen)
    return { classes, height: Math.max(room - 8, 120) };
  }

  protected choose(code: string): void {
    void this.users.changeLanguage(code);
    this.open.set(false);
  }
}
