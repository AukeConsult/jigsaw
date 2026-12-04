import { Component, DestroyRef, ElementRef, effect, inject, viewChild } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { Tips } from '../../tips';

/** the margin under the bar (px), so that the ring round what a tip points at (the home button, say) is seen whole and not cut by the bar */
const RING_ROOM = 12;

/**
 * **The tips bar**: on the very top of the screen, over the menu (in the frame, `play-frame`; the page and the menu begin under it, `--app-tips-top`), the tip of the page that is open (`Tips`, rules `TipTours`): its icon (the logo of the app for the home button) and words, Back and Next (Done at the end),
 * a counter and **"Don't show these tips again"**, which keeps them off on this device (the only way to put them away: they are there so that the person understands the basics of the app). A ring is drawn round what the tip points at.
 */
@Component({
  selector: 'play-tips',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { '(window:resize)': 'tips.look()', '(document:scroll)': 'tips.look()' },
  template: `
    @if (tips.visible() && tips.info(); as info) {
      <ng-container *transloco="let t">
        @if (tips.rect(); as rect) {
          <div class="tips-ring" aria-hidden="true" [style.left.px]="rect.left - 3" [style.top.px]="rect.top - 3" [style.width.px]="rect.width + 6" [style.height.px]="rect.height + 6"></div>
        }
        <section #strip class="tips-strip" role="region" [attr.aria-label]="t('play.tips.label') || 'Tips'">
          @if (tips.step() === 'home') {
            <img class="tips-logo" src="logo.svg" alt="" width="24" height="24">
          } @else {
            <i class="bi tips-icon" [class]="info.icon" aria-hidden="true"></i>
          }
          <div class="tips-text">{{ t('play.tips.' + tips.step()) || info.english }}</div>
          <!-- the choice and the buttons on one line (under the words where there is no room beside them) -->
          <div class="tips-actions">
            <div class="form-check mb-0">
              <input id="tips-off" class="form-check-input" type="checkbox" [checked]="tips.off()" (change)="tips.setOff($any($event.target).checked)">
              <label class="form-check-label" for="tips-off">{{ t('play.tips.dontShow') || "Don't show these tips again" }}</label>
            </div>
            @if (tips.steps().length > 1) {
              <div class="tips-nav">
                <span class="tiny text-body-secondary text-nowrap">{{ t('play.tips.of', { n: tips.position(), total: tips.steps().length }) || tips.position() + ' of ' + tips.steps().length }}</span>
                <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="tips.isFirst()" (click)="tips.back()">{{ t('play.tips.back') || 'Back' }}</button>
                <button type="button" class="btn btn-sm btn-primary" (click)="tips.next()">{{ t('play.tips.next') || 'Next' }}</button>
              </div>
            }
          </div>
        </section>
      </ng-container>
    }
  `,
})
export class PlayTips {
  protected readonly tips = inject(Tips);
  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');
  private reserved = -1;

  constructor() {
    // the page and the menu begin under the bar: the room it takes is kept as `--app-tips-top` (nothing when it is not shown), and what measures the room it has (the board of a puzzle) measures again
    // (measured in the next frame, not in the observer: it changes the room of the page, which would make the observer report a loop of resizes)
    const observer = new ResizeObserver(() => requestAnimationFrame(() => this.reserve()));
    effect((onCleanup) => {
      const el = this.strip()?.nativeElement;
      if (!el) return this.reserve(0);
      observer.observe(el);
      this.reserve();
      onCleanup(() => observer.unobserve(el));
    });
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      this.reserve(0);
    });
  }

  private reserve(size?: number): void {
    const bar = size ?? Math.ceil(this.strip()?.nativeElement.getBoundingClientRect().height ?? 0);
    const px = bar ? bar + RING_ROOM : 0;
    if (px === this.reserved) return;
    this.reserved = px;
    document.documentElement.style.setProperty('--app-tips-top', `${px}px`);
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
}
