import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserLink } from '../../../play/user-link';
import { AccountAliases } from '../account-aliases';

/**
 * **The name or alias of an account, wherever one is shown: a way to its page** (`/play/<alias>/list`). It is given the account's id (its alias is then asked for, `AccountAliases`) or the alias itself where that is at hand, and the words to
 * show. An account with no alias (without a name, or not known yet) or with no page of its own (no logon, `AccountLimits.hasFeed`) is only the words. A press goes to the account and nowhere else: a card or tile it lies on is not pressed with it, and **the account becomes the one the main menu leads back to** (`UserLink`).
 */
@Component({
  selector: 'app-account-link',
  imports: [NgTemplateOutlet, RouterLink],
  template: `<ng-template #words>{{ name() }}</ng-template>@if (to(); as found) {<a [class]="linkClass()" [routerLink]="['/play', found, 'list']" (click)="$event.stopPropagation(); opened(found)"><ng-container *ngTemplateOutlet="words" /></a>} @else {<ng-container *ngTemplateOutlet="words" />}`,
})
export class AccountLink {
  private readonly aliases = inject(AccountAliases);
  private readonly link = inject(UserLink);

  /** the account, by its id */
  readonly id = input<string | undefined>();
  /** its alias, where the page has it already and knows that it has a page */
  readonly alias = input('');
  /** what is shown: its name or its alias */
  readonly name = input.required<string>();
  /** the classes of the link, where the place gives it its look */
  readonly linkClass = input('');

  /** **Pressing it makes the account the one the main menu leads back to**, the same as a visit that begins on its page (`UserLink.cameBy`), wherever the name is shown: on a picture, in a list, in the search. */
  protected opened(alias: string): void {
    this.link.cameBy(alias);
  }

  protected readonly to = computed(() => this.alias() || this.aliases.feedOf(this.id()));
}
