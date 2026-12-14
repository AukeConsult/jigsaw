import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { JigsawUsers } from '../models/shared/jigsaw-user';
import { AccountLimits } from '../models/shared/account-limits';
import { JigsawUserService } from './jigsaw-user.service';

/**
 * **The alias and the name of an account by its id**, for saying who a picture or a package is from (a jigsaw keeps the owner's id and name, a package the id only, and several accounts can have the same name).
 * **Only the accounts that are asked about are read**, never all of them: what is asked at the same moment goes in one question, and an account is asked about once, and again when who plays, or their alias or name,
 * changes, and when `again` says so. An account that is not known (yet, or any more) has none.
 */
@Injectable({ providedIn: 'root' })
export class AccountAliases {
  private readonly users = inject(JigsawUserService);
  private readonly byId = signal<ReadonlyMap<string, { username: string; name: string; protected?: boolean }>>(new Map());
  /** the ids that have been asked about, or are about to be */
  private readonly asked = new Set<string>();
  /** the ids of the next question */
  private waiting: string[] = [];

  constructor() {
    const me = computed(() => `${this.users.user()?.id ?? ''}/${this.users.user()?.username ?? ''}/${this.users.user()?.name ?? ''}`);
    effect(() => {
      me();
      untracked(() => this.ask([...this.asked]));
    });
  }

  /** the alias of the account, or '' */
  of(id: string | undefined): string {
    return this.known(id)?.username || '';
  }

  /** the alias of the account when it has a page of its own (`AccountLimits.hasFeed`), else '' */
  feedOf(id: string | undefined): string {
    const account = this.known(id);
    return account && AccountLimits.hasFeed(account) ? account.username : '';
  }

  /** the name of the account, or '' */
  nameOf(id: string | undefined): string {
    return this.known(id)?.name || '';
  }

  /** asks for the account again: what it says now may not be what was read before (an admin changed it, or it was changed on another device) */
  again(id: string | undefined): void {
    if (id) this.ask([id]);
  }

  private known(id: string | undefined): { username: string; name: string; protected?: boolean } | undefined {
    if (!id) return undefined;
    if (!this.asked.has(id)) this.ask([id]);
    return this.byId().get(id);
  }

  /** puts the ids in the next question, which is sent when everything on the page has said what it wants (nothing is written to a signal here: this is called while a view is worked out) */
  private ask(ids: readonly string[]): void {
    if (!ids.length) return;
    const first = !this.waiting.length;
    for (const id of ids) {
      this.asked.add(id);
      if (!this.waiting.includes(id)) this.waiting.push(id);
    }
    if (first) queueMicrotask(() => void this.read());
  }

  private async read(): Promise<void> {
    const ids = this.waiting.splice(0);
    for (let from = 0; from < ids.length; from += JigsawUsers.BY_ID_MAX) {
      const part = ids.slice(from, from + JigsawUsers.BY_ID_MAX);
      try {
        const found = await this.users.byIds(part);
        this.byId.update((now) => new Map([...now, ...found.map((account) => [account.id, account] as const)]));
      } catch {
        for (const id of part) this.asked.delete(id); // what was read before stays; these are asked again the next time they are wanted
      }
    }
  }
}
