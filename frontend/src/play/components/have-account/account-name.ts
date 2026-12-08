import { Component, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawUsers, JigsawUserSpec, USER_NAME_MAX } from '../../../app/models/shared/jigsaw-user';
import { reasonText } from '../../../app/core/reason';

/**
 * **D4, "What is your name?"** (from D3.A): one field and **Play**. The guest account is made from the name (the alias is made from it, plain, with a number only when it is taken) and the page goes on
 * (`done`). **Unless `force`, an account that is open and has the name, or the alias it would make, is asked about first** (`same`): **"There is already someone called …. Is that you?"**, Yes plays as it
 * (`done`), No makes a new one; when several have the name, a list to choose from. A locked account is not offered: one logs in to it. Under the field, that the account is open.
 */
@Component({
  selector: 'play-account-name',
  imports: [TranslocoDirective],
  host: { class: 'd-block' },
  template: `
    <form class="vstack gap-2" (submit)="$event.preventDefault(); make()" *transloco="let t">
      <label class="h5 mb-1 text-center" for="have-account-name">{{ t('jigsawNew.yourName') || 'What is your name?' }}</label>
      <input id="have-account-name" name="name" class="form-control text-input-name" type="text" autocomplete="name" [attr.maxlength]="nameMax" required [value]="name()" (input)="name.set($any($event.target).value); error.set(''); same.set([])">
      @if (error()) {
        <div class="alert alert-warning py-2 small mb-0" role="alert">{{ error() }}</div>
      }
      @if (same().length) {
        <!-- somebody that is open already has this name: which of them is the person, or is it somebody else with the same name? -->
        <div class="alert alert-light border mb-0" role="alert">
          @if (same().length === 1) {
            <p class="mb-2">{{ t('play.account.sameName', { name: same()[0].name }) || 'There is already someone called ' + same()[0].name + '. Is that you?' }}</p>
            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-primary" [disabled]="making()" (click)="thatIsMe(same()[0])">{{ t('play.account.thatIsMe') || 'Yes, that is me' }}</button>
              <button type="button" class="btn btn-outline-primary" [disabled]="making()" (click)="make(true)">{{ t('play.account.makeNewUser') || 'No, make a new account' }}</button>
            </div>
          } @else {
            <p class="mb-2">{{ t('play.account.sameNames', { count: same().length, name: name().trim() }) || 'There are ' + same().length + ' people called ' + name().trim() + '. Which one is you?' }}</p>
            <div class="list-group mb-2">
              @for (user of same(); track user.id) {
                <button type="button" class="list-group-item list-group-item-action d-flex align-items-center gap-2" [disabled]="making()" (click)="thatIsMe(user)">
                  <span class="flex-grow-1"><strong>{{ user.name }}</strong><span class="text-body-secondary small ms-2">{{ user.username }}</span></span>
                  <i class="bi bi-chevron-right text-body-secondary" aria-hidden="true"></i>
                </button>
              }
            </div>
            <button type="button" class="btn btn-outline-primary" [disabled]="making()" (click)="make(true)">{{ t('play.account.noneOfThem') || 'None of them, make a new account' }}</button>
          }
        </div>
      } @else {
        <button type="submit" class="btn btn-primary" [disabled]="busy() || making() || !name().trim()">{{ t('jigsawNew.play') || 'Play' }}<i class="bi bi-arrow-right ms-2" aria-hidden="true"></i></button>
        <p class="small mb-0 text-center"><i class="bi bi-unlock me-1" aria-hidden="true"></i>{{ t('jigsawNew.guestOpen') || 'Anybody who knows your name can use this account.' }}</p>
      }
    </form>
  `,
})
export class AccountName {
  readonly busy = input(false);
  /** the account was made, or the person is an account that is open: the page goes on */
  readonly done = output<void>();

  private readonly users = inject(JigsawUserService);
  protected readonly name = signal('');
  protected readonly making = signal(false);
  protected readonly error = signal('');
  /** the open accounts that have the name that was said (none: nobody): the person is asked which of them is them (or none) before a new account is made */
  protected readonly same = signal<JigsawUserSpec[]>([]);
  protected readonly nameMax = USER_NAME_MAX;

  protected async make(force = false): Promise<void> {
    const name = this.name().trim();
    const wrong = JigsawUsers.nameError(name);
    if (wrong) return this.error.set(reasonText(wrong));
    this.making.set(true);
    if (!force) {
      const same = await this.sameName(name);
      if (same.length) {
        this.making.set(false);
        return this.same.set(same);
      }
    }
    let made = await this.users.createFromName(name);
    if (made.takenUsername) made = await this.users.createFromName(name, undefined, true);
    this.making.set(false);
    if (made.error) return this.error.set(made.error);
    this.done.emit();
  }

  /** The person is that account, which is open: they play as it and the page goes on. */
  protected async thatIsMe(account: JigsawUserSpec): Promise<void> {
    this.making.set(true);
    const result = await this.users.playAs(account);
    this.making.set(false);
    if (result === 'playing') this.done.emit();
  }

  /** The open accounts that have this name, or the alias it would make (none when the list can not be read: the account is made). */
  private async sameName(name: string): Promise<JigsawUserSpec[]> {
    try {
      const alias = JigsawUsers.usernameFrom(name, '');
      return (await this.users.list()).filter((u) => !u.protected && (JigsawUsers.matches(u, name) || u.username === alias));
    } catch {
      return [];
    }
  }
}
