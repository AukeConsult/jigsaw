import { Component, computed, inject, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../../app/core/i18n';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawUsers, USERNAME_MAX, USERNAME_MIN, USER_NAME_MAX } from '../../../app/models/shared/jigsaw-user';

/**
 * **Making an account of the one without a name** (`models/shared/anonymous.ts`): the visitor gives a name and an alias, and the account they have is from then on an account like any other that is not verified, with all it has
 * (the same UID; its pictures and rounds say the name). **The form says before the press that the account is open to anyone until it is verified with a sign-in.** The alias follows the name as it is typed, until the person writes one of their own. Framed by the notice over the user's own lists and by the account page.
 */
@Component({
  selector: 'play-name-account',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    <form class="vstack gap-2" (submit)="$event.preventDefault(); save()" *transloco="let t">
      <div>
        <label class="form-label mb-1" for="name-account-name">{{ t('play.edit.accountName') || 'Account name' }}</label>
        <input id="name-account-name" name="name" class="form-control text-input-name" type="text" autocomplete="name" [attr.maxlength]="nameMax" required [value]="name()" (input)="name.set($any($event.target).value); error.set('')">
      </div>
      <div>
        <label class="form-label mb-1" for="name-account-alias">{{ t('play.edit.usernameLabel') || 'Account alias' }}</label>
        <input id="name-account-alias" name="username" class="form-control text-input" type="text" autocapitalize="none" spellcheck="false" [attr.minlength]="aliasMin" [attr.maxlength]="aliasMax" required [value]="alias()" (input)="typed.set($any($event.target).value); error.set('')">
      </div>
      @if (error()) {
        <div class="alert alert-warning py-2 small mb-0" role="alert">{{ error() }}</div>
      }
      <div class="alert alert-warning py-2 small mb-0"><i class="bi bi-unlock me-1" aria-hidden="true"></i>{{ t('play.openAccount') || 'An account is open to anyone: anybody can pick it, see everything in it and delete it. It is private only after you verify it with a sign-in.' }}</div>
      <button type="submit" class="btn btn-primary" [disabled]="busy() || !name().trim()"><i class="bi bi-check-lg me-1" aria-hidden="true"></i>{{ t('play.nameAccount.button') || 'Make my account' }}</button>
    </form>
  `,
})
export class NameAccount {
  private readonly users = inject(JigsawUserService);

  /** the account has its name now */
  readonly done = output<void>();

  protected readonly name = signal('');
  /** the alias the person wrote (null: it follows the name) */
  protected readonly typed = signal<string | null>(null);
  protected readonly alias = computed(() => this.typed() ?? (this.name().trim() ? JigsawUsers.usernameFrom(this.name(), '') : ''));
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly nameMax = USER_NAME_MAX;
  protected readonly aliasMin = USERNAME_MIN;
  protected readonly aliasMax = USERNAME_MAX;

  protected async save(): Promise<void> {
    if (this.busy()) return;
    const wrong = JigsawUsers.nameError(this.name()) || JigsawUsers.usernameError(this.alias());
    if (wrong) return this.error.set(wrong);
    this.busy.set(true);
    const refused = await this.users.giveName(this.alias(), this.name().trim());
    this.busy.set(false);
    if (!refused) return this.done.emit();
    // somebody else has the alias (said in the person's language); anything else as the server says it
    this.error.set((await this.users.lookup(this.alias())) ? tr('play.edit.usernameTaken', 'Taken: somebody else has this alias.') : refused);
  }
}
