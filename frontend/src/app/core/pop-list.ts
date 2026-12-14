import { ElementRef, Signal, effect, signal } from '@angular/core';

/**
 * **A list or a question that opens by a button, over the whole page** (`.share-menu[popover]`, the top layer: in a row or a card, or a band that scrolls, it would else be cut, covered or put in the wrong place).
 * It starts just under the button, or just over it when the button is in the lower half of the window, and is **whole inside the window**: it is pulled back from there where there is not room enough (a phone held
 * sideways), also when it grows. Made where a component is made (it has an effect), with the list as it is drawn (`viewChild`).
 */
export class PopList {
  /** where the list starts from the top, or (the other of the two) from the bottom of the window */
  readonly top = signal<number | null>(48);
  readonly bottom = signal<number | null>(null);
  /** where it starts from the left, when it opens beside its button (null: at the right of the window, as the stylesheet has it) */
  readonly left = signal<number | null>(null);

  constructor(drawn: Signal<ElementRef<HTMLElement> | undefined>) {
    effect((onCleanup) => {
      const list = drawn()?.nativeElement;
      if (!list) return;
      list.showPopover?.();
      const sizes = new ResizeObserver(() => this.keepInside(list));
      sizes.observe(list);
      onCleanup(() => sizes.disconnect());
    });
  }

  /** before the list is opened: by this button */
  place(button: HTMLElement, beside = false): void {
    const at = button.getBoundingClientRect();
    const below = at.top < window.innerHeight / 2;
    this.top.set(below ? Math.round(at.bottom) + 4 : null);
    this.bottom.set(below ? null : Math.round(window.innerHeight - at.top) + 4);
    this.left.set(beside ? Math.round(at.left) : null);
  }

  private keepInside(list: HTMLElement): void {
    const most = Math.max(8, window.innerHeight - list.offsetHeight - 8);
    for (const from of [this.top, this.bottom]) from.update((at) => (at === null ? null : Math.min(at, most)));
    const widest = Math.max(8, window.innerWidth - list.offsetWidth - 8);
    this.left.update((at) => (at === null ? null : Math.min(at, widest)));
  }
}
