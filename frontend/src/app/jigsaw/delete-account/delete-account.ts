import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../core/i18n';
import { JigsawUserService } from '../jigsaw-user.service';
import { refusalText } from '../../core/reason';

/**
 * **Asking before an account is deleted, and deleting it**: what goes with it, that it cannot be undone, Yes and Cancel. The one such question, framed by the account page (the account that plays), the page of the
 * levels (an admin) and the box of the accounts of a sign-in. The server decides who may and when not, and its reason is shown here. **Frame it where it stays while the account goes** (not inside an `@if` of
 * the account that plays or of the accounts of the sign-in), or `deleted` is never heard.
 */
@Component({
  selector: 'app-delete-account',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawUser')],
  host: { class: 'd-block' },
  templateUrl: './delete-account.html',
})
export class DeleteAccount {
  private readonly users = inject(JigsawUserService);

  readonly account = input.required<{ id: string; name: string; username: string }>();
  /** done before it is deleted (the account page saves what waits in its form, so nothing is saved to an account that is gone) */
  readonly before = input<() => Promise<unknown>>();
  readonly deleted = output();
  readonly cancelled = output();

  protected readonly busy = signal(false);
  /** why it did not go, forgotten when another account is asked about */
  protected readonly error = linkedSignal({ source: () => this.account().id, computation: () => '' });
  /** other sign-ins stop the account's own person, not an admin who deletes the account of another */
  protected readonly loginsMatter = computed(() => !this.users.isAdmin() || this.users.user()?.id === this.account().id);

  protected async confirm(): Promise<void> {
    const { id } = this.account();
    this.busy.set(true);
    this.error.set('');
    try {
      await this.before()?.();
      await this.users.remove(id);
      this.deleted.emit();
    } catch (err) {
      this.error.set(refusalText(err, tr('jigsawUser.deleteAccount.failed', 'Could not delete the account: try again.')));
      this.busy.set(false);
    }
  }
}
