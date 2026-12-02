import { Component, ElementRef, computed, inject, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../core/language.service';
import { JigsawUserService } from '../jigsaw-user.service';
import { LanguageList } from '../language-list/language-list';
import { LanguagePopup } from '../language-list/language-popup';

/**
 * The choice of the language of the app: **one row that shows the flag and the name of the language in use, and opens the list of languages one step down**
 * (each with its flag; the one in use is marked). The app is shown in the language at once, and it is kept on the device and, in the background, as the language of the account that plays (`JigsawUserService.changeLanguage`).
 * The app has it in the menu of the helper: on the account pages for everybody, and on the home page for nobody (a user also has the language in the preferences), and the frames of the admin and of signing in have it in their bar. The host is a row of the list it is in
 * (`list-group-item`), so it can be put in a menu that is a `list-group`. **In a bar** (`inBar` says at which edge of the window the bar is) it is one button of the bar, and its list opens over the page, away from that edge; a press elsewhere closes it.
 * **The list is the same everywhere a language is chosen** (`LanguagePopup`, `app-language-list`; the account page and the preferences have it too, `app-language-field`): it is always whole inside the window, and **it stands in as many columns as the room allows**,
 * so thirty languages are as easy to choose from as ten; where there is not room for them all it scrolls (a finger on it scrolls it and does not move the menu: the press is kept from it). A floating menu that nearly fills the window has no room for it under itself: there the list lies over the menu.
 * The languages are `JIGSAW_LANGUAGES` (`LanguageService.languages`), the same list Transloco uses.
 */
@Component({
  selector: 'app-language-select',
  imports: [TranslocoDirective, LanguageList],
  providers: [provideTranslocoScope('jigsawShell')],
  host: { class: 'd-block', '[class.list-group-item]': '!inBar()', '[class.p-0]': '!inBar()', '[class.position-relative]': 'inBar()', '[class.position-static]': '!inBar() && popup.open() && popup.room().classes', '(document:pointerdown)': 'popup.pressedElsewhere($event)' },
  template: `
    <ng-container *transloco="let t">
      @if (inBar()) {
        <button type="button" class="nav-link d-flex align-items-center gap-1" aria-haspopup="menu" [attr.aria-expanded]="popup.open()" [title]="current().name" [attr.aria-label]="(t('jigsawShell.language') || 'Language') + ': ' + current().name" (click)="popup.toggle()">
          <img class="flag" [src]="'flags/' + current().code + '.svg'" alt="" width="24" height="16"><span class="fit-label" [class.menu-label]="wordUnder()">{{ current().name }}</span><i class="bi" [class.bi-chevron-down]="!popup.open()" [class.bi-chevron-up]="popup.open()" aria-hidden="true"></i>
        </button>
        @if (popup.open()) {
          <div class="dropdown-menu show overflow-auto language-popup" [class]="popup.room().classes" [style.max-height.px]="popup.room().height" role="menu" (pointerdown)="$event.stopPropagation()">
            <app-language-list [languages]="language.languages" [value]="language.lang()" [columns]="popup.room().columns" (chosen)="choose($event)" />
          </div>
        }
      } @else {
      <button type="button" class="list-group-item list-group-item-action border-0 rounded-0 d-flex align-items-center gap-2" aria-haspopup="menu" [attr.aria-expanded]="popup.open()" [attr.aria-label]="(t('jigsawShell.language') || 'Language') + ': ' + current().name" (click)="popup.toggle()">
        <img class="flag" [src]="'flags/' + current().code + '.svg'" alt="" width="24" height="16">{{ current().name }}<i class="bi ms-auto" [class.bi-chevron-down]="!popup.open()" [class.bi-chevron-up]="popup.open()" aria-hidden="true"></i>
      </button>
      @if (popup.open()) {
        <div class="overflow-auto" [class]="popup.room().classes" [style.max-height.px]="popup.room().height" (pointerdown)="$event.stopPropagation()">
          <app-language-list [languages]="language.languages" [value]="language.lang()" [inRows]="true" (chosen)="choose($event)" />
        </div>
      }
      }
    </ng-container>
  `,
})
export class LanguageSelect {
  protected readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly users = inject(JigsawUserService);
  /** it is one button of a bar, not a row of a list: the edge of the window the bar is at */
  readonly inBar = input<'top' | 'bottom' | 'left' | 'right' | null>(null);
  /** the name is under the flag, as the words of the other entries of the app's menu across the top or the bottom are under their icons, and is written like them (`menu-label`); not in the bars of the admin and of signing in */
  readonly wordUnder = input(false);
  protected readonly popup = new LanguagePopup(() => this.host.nativeElement, () => this.inBar(), () => this.language.languages.length);
  protected readonly current = computed(() => this.language.languages.find((l) => l.code === this.language.lang()) ?? this.language.languages[0]);

  protected choose(code: string): void {
    void this.users.changeLanguage(code);
    this.popup.close();
  }
}
