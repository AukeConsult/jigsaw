import { Injectable } from '@angular/core';
import { preferenceSignal } from '../app/core/preferences';

const isAlias = (value: unknown): value is string => typeof value === 'string';

/**
 * **Whose link the person came in by**: the alias of the account, when a visit began on one of its pages (`/play/<alias>/…`). Kept on this device (`play.fromAlias`), so the main menu has a button back to that account,
 * also another day; a visit that begins on another account's page replaces it.
 */
@Injectable({ providedIn: 'root' })
export class UserLink {
  private readonly kept = preferenceSignal<string>('play.fromAlias', '', isAlias);
  /** '' when nobody's */
  readonly alias = this.kept.asReadonly();

  cameBy(alias: string): void {
    this.kept.set(alias);
  }

  /** no account has this alias (any more): the button would lead nowhere */
  gone(alias: string): void {
    if (this.kept() === alias) this.kept.set('');
  }
}
