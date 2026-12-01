import { AfterViewInit, Component, ElementRef, inject, input, output } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/**
 * **"Do you already have an account?"**: the short stop before a picture is saved or a puzzle is started by somebody who has no account here, or one without a name (`mayHaveAccountElsewhere`), since they may have one from
 * before, say from another device. **It says that going on adds what is played and uploaded to an open guest account** (no password: open by the person's own choice, for fast and simple use; nothing in it can be shared). **Continue without an account** goes on as a visitor (`continued`); **Yes, I have one**, under it and in the same style, leads to the account page (`existing`). The page that frames it shows it in place of what was pressed, and it is
 * brought into view.
 */
@Component({
  selector: 'play-have-account',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawNew')],
  host: { class: 'd-block' },
  template: `
    <div class="alert alert-info text-center mb-0" role="alert" *transloco="let t">
      <p class="fw-semibold mb-1">{{ t('jigsawNew.haveAccount') || 'Do you already have an account?' }}</p>
      <p class="small mb-2">{{ t('jigsawNew.haveAccountHelp') || 'If you have one from before, for example from another device, use it, so your pictures and rounds stay together.' }}</p>
      <p class="small mb-2"><i class="bi bi-unlock me-1" aria-hidden="true"></i>{{ t('jigsawNew.guestOpen') || 'Without an account, what you play and upload is added to an open guest account on this device. It has no password, and nothing in it can be shared. Make an account to share. An account is private only after you verify it with a sign-in.' }}</p>
      <!-- the two choices look the same, one over the other; going on without comes first -->
      <div class="d-grid gap-2">
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="continued.emit()">{{ t('jigsawNew.haveAccountNo') || 'Continue without an account' }}<i class="bi bi-arrow-right ms-2" aria-hidden="true"></i></button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="existing.emit()">{{ t('jigsawNew.haveAccountYes') || 'Yes, I have one' }}<i class="bi bi-arrow-right ms-2" aria-hidden="true"></i></button>
      </div>
    </div>
  `,
})
export class HaveAccount implements AfterViewInit {
  readonly busy = input(false);
  readonly continued = output<void>();
  readonly existing = output<void>();

  private readonly element = inject(ElementRef<HTMLElement>);

  ngAfterViewInit(): void {
    // (after the words are there: the question is as high as them)
    setTimeout(() => this.element.nativeElement.scrollIntoView({ block: 'center' }), 100);
  }
}
