import { Component, ElementRef, HostListener, computed, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { HaveAccount } from '../../../play/components/have-account/have-account';
import { PopList } from '../../core/pop-list';
import { LogonLanding } from '../../logons/logon-landing';
import { FollowKind } from '../../models/shared/follow';
import { FollowsService } from '../follows.service';
import { JigsawUserService } from '../jigsaw-user.service';

/**
 * **Follow**: an account (a bookmark of a person) or one picture, to have it on one's own home page (`models/shared/follow.ts`). Pressed again it stops. **Not shown for what is one's own.**
 * **A picture from an account that is followed has a mark instead of the button** (the person with a check): it is on the home page already. A picture that is also followed by itself keeps its button, so that can be stopped.
 * Somebody with no account that plays is asked to make one, right by the button (`play-have-account` without Continue anonymously: there has to be an account to keep it with), and one made right there follows at once (one who goes to the sign-in page presses Follow again after it).
 */
@Component({
  selector: 'app-follow-button',
  imports: [TranslocoDirective, HaveAccount],
  providers: [provideTranslocoScope('play')],
  template: `
    <ng-container *transloco="let t">
      @if (byAccount()) {
        @let theirs = t('play.follow.theirs') || 'Following this account';
        @if (onPicture()) {
          <span class="btn btn-overlay follow-by-account" role="img" [title]="theirs" [attr.aria-label]="theirs"><i class="bi bi-person-check-fill" aria-hidden="true"></i></span>
        } @else {
          <span class="follow-by-account text-body-secondary"><i class="bi bi-person-check-fill me-1" aria-hidden="true"></i>{{ theirs }}</span>
        }
      } @else if (shown()) {
        @let words = followed() ? (t('play.follow.on') || 'Following') : (t('play.follow.off') || 'Follow');
        <button type="button" class="btn follow-trigger text-nowrap" [class.btn-overlay]="onPicture()" [class.btn-heading]="!onPicture()" [class.btn-outline-secondary]="!onPicture() && !followed()" [class.btn-primary]="!onPicture() && followed()"
                [class.is-followed]="followed()" [title]="words" [attr.aria-label]="iconOnly() ? words : null" [attr.aria-pressed]="followed()" (click)="press($event)">
          <i class="bi" [class]="icon()" aria-hidden="true"></i>@if (!iconOnly()) {<span class="ms-1">{{ words }}</span>}
        </button>
        @if (asking()) {
          <div #list popover="manual" class="dropdown-menu share-menu show px-3 py-2 share-account" [style.top.px]="at.top()" [style.bottom.px]="at.bottom()" role="dialog" [attr.aria-label]="t('play.follow.off') || 'Follow'">
            <p class="small mb-2">{{ t('play.follow.needsAccount') || 'Make an account to follow. What you follow is then on your home page.' }}</p>
            <play-have-account [bringIntoView]="false" [mayContinue]="false" (continued)="accountMade()" (account)="toLogin($event)" />
          </div>
        }
      }
    </ng-container>
  `,
})
export class FollowButton {
  readonly kind = input.required<FollowKind>();
  /** the account or the picture */
  readonly targetId = input.required<string>();
  /** of a picture: the account it is from (one's own is not followed) */
  readonly ownerId = input<string | undefined>();
  /** the button lies on a picture: the small see-through one */
  readonly onPicture = input(false);
  readonly iconOnly = input(false);

  private readonly follows = inject(FollowsService);
  private readonly users = inject(JigsawUserService);
  private readonly router = inject(Router);
  private readonly landing = inject(LogonLanding);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  protected readonly at = new PopList(this.list);
  protected readonly asking = signal(false);

  protected readonly shown = computed(() => {
    const me = this.users.user()?.id;
    return !me || (this.kind() === 'account' ? this.targetId() !== me : this.ownerId() !== me);
  });
  protected readonly followed = computed(() => this.follows.follows(this.kind(), this.targetId()));
  /** a picture that is not followed by itself, from an account that is (one's own account is never followed) */
  protected readonly byAccount = computed(() => this.kind() === 'picture' && !this.followed() && this.follows.follows('account', this.ownerId() ?? ''));
  protected readonly icon = computed(() => {
    if (this.kind() === 'account') return this.followed() ? 'bi-person-check-fill' : 'bi-person-plus';
    return this.followed() ? 'bi-bookmark-check-fill' : 'bi-bookmark-plus';
  });

  protected press(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.users.acting()) return void this.follows.set(this.kind(), this.targetId(), !this.followed());
    this.at.place(event.currentTarget as HTMLElement);
    this.asking.update((now) => !now);
  }

  /** an account was made or chosen in the question: it follows at once */
  protected async accountMade(): Promise<void> {
    this.asking.set(false);
    if (await this.users.ensure()) await this.follows.set(this.kind(), this.targetId(), true);
  }

  /** to the sign-in page, and back to this page when it is done */
  protected toLogin(how: 'login' | 'signup'): Promise<void> {
    return this.landing.toLogin(how, { next: this.router.url });
  }

  /** a press anywhere else closes the question */
  @HostListener('document:click', ['$event'])
  close(event: MouseEvent): void {
    if (this.asking() && !this.host.nativeElement.contains(event.target as Node | null)) this.asking.set(false);
  }
}
