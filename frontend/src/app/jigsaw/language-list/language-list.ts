import { Component, computed, input, output } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/**
 * The languages to choose from, **one under the other and, where the room allows, in columns** (the more languages, the more columns, filled from the top down), each with its flag; the one in use is marked.
 * It is the inside of every list of languages (`LanguagePopup` says how many columns there is room for); it only says what was pressed. In a menu it is dropdown entries, in a list of rows (the floating menu)
 * rows of that list.
 */
@Component({
  selector: 'app-language-list',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawShell')],
  host: { class: 'language-list', '[class.language-list-wide]': 'columns() > 1', '[style.--language-columns]': 'columns()', '[style.--language-rows]': 'rows()' },
  template: `
    <ng-container *transloco="let t">
      @for (l of languages(); track l.code) {
        <button type="button" role="menuitemradio" [class]="rowClass()" [attr.aria-checked]="l.code === value()" [class.active]="l.code === value()" [attr.aria-label]="inRows() ? (t('jigsawShell.language') || 'Language') + ': ' + l.name : null" (click)="chosen.emit(l.code)">
          <img class="flag" [src]="'flags/' + l.code + '.svg'" alt="" width="24" height="16">{{ l.name }}
        </button>
      }
    </ng-container>
  `,
})
export class LanguageList {
  readonly languages = input.required<readonly { code: string; name: string }[]>();
  /** the code of the language in use */
  readonly value = input.required<string>();
  /** how many columns they stand in */
  readonly columns = input(1);
  /** the entries are rows of a list (`list-group`), not entries of a dropdown */
  readonly inRows = input(false);
  readonly chosen = output<string>();
  protected readonly rows = computed(() => Math.ceil(this.languages().length / Math.max(1, this.columns())));
  protected readonly rowClass = computed(() =>
    this.inRows()
      ? 'list-group-item list-group-item-action border-0 rounded-0 d-flex align-items-center gap-2 ps-4'
      : 'dropdown-item d-flex align-items-center gap-2',
  );
}
