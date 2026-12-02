import { Component, ElementRef, afterRenderEffect, inject, input, output } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { scrollParent } from '../core/theme';

/**
 * **Endless scroll: the mark under every list** (the home page, My pictures, My rounds, everybody's rounds, and the lists that are shown a part at a time, `Revealed`). The list shows it while there is more. It is watched, and the next batch is asked for (`more`) when it is near
 * (400 px before it is in view), one at a time. **The batches are asked for until the screen is full**: a watcher speaks only when the mark comes near or goes away, so it is made anew for each batch that has come
 * (`read` changes), and says at once if the mark is still near (not after a batch that failed: it would be asked for again and again). A browser that cannot watch gets a button.
 */
@Component({
  selector: 'app-load-more',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block mt-3 text-center' },
  template: `<ng-container *transloco="let t">
    @if (loading()) {
      <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
    } @else if (needsButton) {
      <button type="button" class="btn btn-outline-secondary" (click)="more.emit()">{{ t('play.more') || 'Show more' }}</button>
    } @else {
      <span class="d-inline-block py-2">&nbsp;</span>
    }
  </ng-container>`,
})
export class LoadMore {
  /** a batch is being read */
  readonly loading = input.required<boolean>();
  /** what has been read so far: when it changes, the mark is watched anew */
  readonly read = input.required<unknown>();
  /** the next batch is wanted */
  readonly more = output<void>();

  /** this browser cannot tell when the mark is in view */
  protected readonly needsButton = typeof IntersectionObserver === 'undefined';
  private readonly mark = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect((onCleanup) => {
      this.read();
      this.loading(); // also when a batch has just been read: the mark is looked at anew, so a list whose end is still in view goes on at once
      if (this.needsButton) return;
      const watcher = new IntersectionObserver(
        (seen) => {
          if (seen.some((s) => s.isIntersecting) && !this.loading()) this.more.emit();
        },
        { root: scrollParent(this.mark), rootMargin: '0px 0px 400px 0px' }, // the page that scrolls inside the window (a phone), else the window
      );
      watcher.observe(this.mark);
      onCleanup(() => watcher.disconnect());
    });
  }
}
