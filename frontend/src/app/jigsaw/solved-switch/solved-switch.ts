import { Component, computed, inject, model } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { SolvedService } from '../solved.service';

/**
 * **The green check that lists only the pictures the user has solved, only an icon** (on the top of the home page and of My pictures, beside the heart): the same mark the tiles have for a solved picture
 * (`[(only)]`: each page keeps its own, the home page in `ListView.solved`, My pictures in `jigsaw.userSolved`). **It is shown only while the user has solved something, or while the list is only the solved**
 * (or there would be no way back from an empty list).
 */
@Component({
  selector: 'app-solved-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `<ng-container *transloco="let t">
    @if (shown()) {
      <div class="segmented" role="group">
        <input id="quick-solved" type="checkbox" class="btn-check" autocomplete="off" [checked]="only()" [attr.aria-label]="t('play.solvedByYou') || 'You have solved this'" (change)="only.set($any($event.target).checked)">
        <label class="btn" for="quick-solved" [title]="t('play.solvedByYou') || 'You have solved this'"><i class="bi icon-md" [class]="only() ? 'bi-check-circle-fill text-success' : 'bi-check-circle'" aria-hidden="true"></i></label>
      </div>
    }
  </ng-container>`,
})
export class SolvedSwitch {
  /** only the solved ones are listed */
  readonly only = model.required<boolean>();
  private readonly solved = inject(SolvedService);
  protected readonly shown = computed(() => this.solved.ids().size > 0 || this.only());
}
