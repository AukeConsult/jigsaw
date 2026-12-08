import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/** how small the text may be made (a factor of its own size) */
const SMALLEST = 0.35;
const STEP = 0.05;

/**
 * **Words that are made smaller until they fit their box**, instead of being left out: the box gets `--app-fit` (1, or less when the one element in it is higher or wider than the room), and the styles
 * multiply their text sizes by it. The box and what is in it are watched, so a new size of the picture, another language or another text size fits again.
 */
@Directive({ selector: '[appFitText]' })
export class FitText {
  constructor() {
    const box = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let frame = 0;
    // fitted at the next frame: a size that is changed inside the observer's own call is not reported well
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(box));
    });
    afterNextRender(() => {
      watch.observe(box);
      if (box.firstElementChild) watch.observe(box.firstElementChild);
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    });
  }
}

/** The biggest factor, a step at a time from 1, with which what is in the box is inside its padding. */
function fit(box: HTMLElement): void {
  const content = box.firstElementChild as HTMLElement | null;
  if (!content) return;
  for (let factor = 1; ; factor -= STEP) {
    box.style.setProperty('--app-fit', factor.toFixed(2));
    const style = getComputedStyle(box); // (the padding follows the text size, so it is read for each factor)
    const width = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (factor <= SMALLEST || (content.offsetWidth <= width + 1 && content.offsetHeight <= height + 1)) return;
  }
}
