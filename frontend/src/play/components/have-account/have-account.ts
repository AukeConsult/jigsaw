import { AfterViewInit, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { AccountGuests } from './account-guests';
import { AccountHave } from './account-have';
import { AccountMake } from './account-make';
import { AccountName } from './account-name';
import { AccountStart } from './account-start';

/** the screens: D1 `start`, D2 `have`, D2.B `guests`, D3 `make`, D4 `name` */
type Step = 'start' | 'have' | 'guests' | 'make' | 'name';

/** where Back goes from each screen (D1 has none) */
const BACK: Record<Step, Step | null> = { start: null, have: 'start', guests: 'have', make: 'start', name: 'make' };

/**
 * **The whole of logging on and making an account, as ONE component** (decided 2026-12-02; the steps D1 to D4 are in `docs/guide/users-and-logon.md`, "The question every page asks"): a dialog with one
 * question on each screen, for somebody who has no account here or one without a name, asked before a picture is saved or a puzzle is started, and the whole of the account page of somebody who is not
 * signed in. **This component only keeps the step and the way Back; each screen is a small component of its own**: `play-account-start` (D1), `play-account-have` (D2), `play-account-guests` (D2.B, with
 * `play-open-accounts`), `play-account-make` (D3) and `play-account-name` (D4, which makes the guest account). **A page only says what happens when the person is through:** `continued` (an account that
 * needs no sign-in plays, or the person goes on anonymously) and `account` (to the sign-in page: `login` to log in, `signup` on creating the sign-in, from which the account is made at once). The page
 * that frames it shows it in place of what was pressed, and it is brought into view (not on the account page, which is it: `bringIntoView`). **Where an account is needed, D1 has no Continue anonymously** (`mayContinue` false: the Share button's list and the notice over My pictures and My rounds), the rest is the same.
 */
@Component({
  selector: 'play-have-account',
  imports: [TranslocoDirective, AccountStart, AccountHave, AccountGuests, AccountMake, AccountName],
  providers: [provideTranslocoScope('jigsawNew', 'play')],
  host: { class: 'd-block' },
  template: `
    <div class="bg-body border rounded-4 shadow-sm p-3 vstack gap-3" role="group" *transloco="let t">
      @switch (step()) {
        @case ('start') {
          <play-account-start [busy]="busy()" (have)="step.set('have')" (none)="step.set('make')" [mayContinue]="mayContinue()" [mayCancel]="mayCancel()" (anonymous)="continued.emit()" (cancelled)="cancelled.emit()" />
        }
        @case ('have') {
          <play-account-have (login)="account.emit('login')" (guest)="step.set('guests')" />
        }
        @case ('guests') {
          <play-account-guests (picked)="picked($event)" />
        }
        @case ('make') {
          <play-account-make (guest)="step.set('name')" (login)="account.emit('signup')" />
        }
        @case ('name') {
          <play-account-name [busy]="busy()" (done)="continued.emit()" />
        }
      }
      @if (back(); as before) {
        <button type="button" class="btn btn-sm btn-link align-self-start p-0" (click)="step.set(before)"><i class="bi bi-arrow-left me-1" aria-hidden="true"></i>{{ t('play.infoBack') || 'Back' }}</button>
      }
    </div>
  `,
})
export class HaveAccount implements AfterViewInit {
  readonly busy = input(false);
  /** whether the question is scrolled into view when it appears (a page that is made of it does not need to) */
  readonly bringIntoView = input(true);
  /** whether Continue anonymously is offered: not where an account is needed for something an account without a name cannot do (Share, Challenge) */
  readonly mayContinue = input(true);
  /** whether Cancel is the third button where Continue anonymously is not offered: a page that has somewhere to go back to says so, and listens to `cancelled` */
  readonly mayCancel = input(false);
  /** Cancel was pressed on the first screen */
  readonly cancelled = output<void>();
  /** go on: without an account, with the guest account that was just made, or with the account the person pressed or said they are */
  readonly continued = output<void>();
  /** to the sign-in page, on creating a sign-in (`signup`), or to log in to an account from before (`login`) */
  readonly account = output<'login' | 'signup'>();

  private readonly users = inject(JigsawUserService);
  private readonly element = inject(ElementRef<HTMLElement>);
  protected readonly step = signal<Step>('start');

  ngAfterViewInit(): void {
    // (after the words are there: the question is as high as them)
    if (this.bringIntoView()) setTimeout(() => this.element.nativeElement.scrollIntoView({ block: 'center' }), 100);
  }

  /** the screen Back goes to (none on the first) */
  protected back(): Step | null {
    return BACK[this.step()];
  }

  /** A guest account was pressed in the list (D2.B): the person plays as it and the page goes on; a login is needed for one that turned out to be locked. */
  protected async picked(user: JigsawUserSpec): Promise<void> {
    const result = await this.users.playAs(user);
    if (result === 'playing') this.continued.emit();
    else if (result === 'logon') this.account.emit('login');
  }
}
