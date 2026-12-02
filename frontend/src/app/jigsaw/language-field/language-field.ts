import { Component, ElementRef, computed, inject, input, output, viewChild } from '@angular/core';
import { LanguageList } from '../language-list/language-list';
import { LanguagePopup } from '../language-list/language-popup';
import { LanguageService } from '../../core/language.service';

/**
 * A field of a form that chooses a language: **a button with the flag and the name of the chosen one, which opens the same list as the menu of the app** (`LanguagePopup`, `app-language-list`: the flags, and as many
 * columns as the room allows, so any number of languages is easy to choose from). It only says what was chosen; the page that frames it decides what that changes (the account page, the preferences). Its label is the
 * page's, tied to it by `fieldId`.
 */
@Component({
  selector: 'app-language-field',
  imports: [LanguageList],
  host: { class: 'd-block', '(document:pointerdown)': 'popup.pressedElsewhere($event)', '(keydown.escape)': 'popup.close()' },
  template: `
    <div #box class="position-relative d-inline-block mw-100">
    <button type="button" [id]="fieldId()" class="form-select text-start d-inline-flex align-items-center gap-2 w-auto" [class.form-select-sm]="compact()" [disabled]="disabled()" aria-haspopup="menu" [attr.aria-expanded]="popup.open()" (click)="popup.toggle()">
      <img class="flag" [src]="'flags/' + value() + '.svg'" alt="" width="24" height="16">{{ name() }}
    </button>
    @if (popup.open()) {
      <div class="dropdown-menu show overflow-auto language-popup" [class]="popup.room().classes" [style.max-height.px]="popup.room().height" role="menu" (pointerdown)="$event.stopPropagation()">
        <app-language-list [languages]="language.languages" [value]="value()" [columns]="popup.room().columns" (chosen)="choose($event)" />
      </div>
    }
    </div>
  `,
})
export class LanguageField {
  readonly fieldId = input.required<string>();
  /** the code of the language that is chosen */
  readonly value = input.required<string>();
  /** the small size, for a card of small choices */
  readonly compact = input(false);
  /** it cannot be changed now */
  readonly disabled = input(false);
  readonly chosen = output<string>();
  protected readonly language = inject(LanguageService);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  protected readonly popup = new LanguagePopup(() => this.box().nativeElement, () => 'field', () => this.language.languages.length);
  protected readonly name = computed(() => this.language.languages.find((l) => l.code === this.value())?.name ?? this.value());

  protected choose(code: string): void {
    this.chosen.emit(code);
    this.popup.close();
  }
}
