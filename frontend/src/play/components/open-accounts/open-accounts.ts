import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { preferenceSignal } from '../../../app/core/preferences';
import { AccountAvatar } from '../../../app/jigsaw/account-avatar/account-avatar';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawUsers, JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';

/**
 * **The open accounts, to press your name in** (the list of D2.B of the dialogs, `play-have-account`, and the list of the account page of somebody who is signed in). **Only the open ones are listed**: a
 * locked account is logged in to, and `exclude` leaves out the ones the signed-in login is verified for (they are in their own box). The last used first; a search field when there are many (what is typed
 * is kept, `play.userFilter`). A press says which account (`picked`); what it means (play as it, log in first) is for the page that frames the list. **It says so when there are none.**
 */
@Component({
  selector: 'play-open-accounts',
  imports: [TranslocoDirective, AccountAvatar],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2" *transloco="let t">
      @if (list() === null) {
        <div class="text-body-secondary" role="status">{{ t('play.account.lookingUsers') || 'Looking for the accounts…' }}</div>
      } @else if (!open().length) {
        <div class="text-body-secondary" role="status">{{ t('play.account.noGuests') || 'There are no guest accounts yet.' }}</div>
      } @else {
        @if (open().length > 8) {
          <input class="form-control" type="search" name="filter" [attr.placeholder]="t('play.account.findUser') || 'Find an account'" [attr.aria-label]="t('play.account.findUser') || 'Find an account'" [value]="filter()" (input)="filter.set($any($event.target).value)">
        }
        <div class="list-group">
          @for (user of shown(); track user.id) {
            <button type="button" class="list-group-item list-group-item-action d-flex align-items-center gap-2" (click)="picked.emit(user)">
              <app-account-avatar [id]="user.id" [at]="user.pictureAt" />
              <span class="flex-grow-1"><strong>{{ user.name }}</strong><span class="text-body-secondary small ms-2">{{ user.username }}</span></span>
              <i class="bi bi-chevron-right text-body-secondary" aria-hidden="true"></i>
            </button>
          } @empty {
            <div class="list-group-item text-body-secondary">{{ t('play.account.nobodyFits') || 'Nobody fits that.' }}</div>
          }
        </div>
      }
    </div>
  `,
})
export class OpenAccounts implements OnInit {
  /** ids of accounts that are not listed */
  readonly exclude = input<readonly string[]>([]);
  readonly picked = output<JigsawUserSpec>();

  private readonly users = inject(JigsawUserService);
  /** the accounts (null: not read yet) */
  protected readonly list = signal<JigsawUserSpec[] | null>(null);
  protected readonly filter = preferenceSignal('play.userFilter', '', (v): v is string => typeof v === 'string');
  protected readonly open = computed(() => {
    const left = new Set(this.exclude());
    return (this.list() ?? []).filter((u) => !u.protected && !left.has(u.id)).sort(JigsawUsers.byLastUsed);
  });
  /** the open accounts that fit what is typed (the name or the alias) */
  protected readonly shown = computed(() => {
    const text = this.filter().trim().toLowerCase();
    return this.open().filter((u) => !text || u.name.toLowerCase().includes(text) || u.username.includes(text));
  });

  async ngOnInit(): Promise<void> {
    try {
      this.list.set(await this.users.list());
    } catch {
      this.list.set([]);
    }
  }
}
