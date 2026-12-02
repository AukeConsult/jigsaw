import { signal } from '@angular/core';

/** At which edge of the window the button is (a bar), or `field` for a field in a page; none is a row in a list. */
export type LanguageEdge = 'top' | 'bottom' | 'left' | 'right' | 'field' | null;

/** Where an open list of languages lies, how high it may be and in how many columns it is laid out. */
export interface LanguageRoom {
  /** where it lies (its classes; none: where it is in the page) */
  classes: string;
  /** how high it may be, in pixels */
  height: number;
  /** how many columns the languages stand in */
  columns: number;
}

/** A size of the look (`--app-language-column`, `--app-language-row`, in rem) in pixels. */
function tokenPx(name: string, fallbackRem: number): number {
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const rem = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return (Number.isFinite(rem) ? rem : fallbackRem) * root;
}

/**
 * **One open list of languages, wherever it is chosen** (the menu of the app, the bars of the admin and of signing in, the account page and the preferences). It knows whether the list is open, closes it when
 * something else is pressed, and **sees where there is room when it is opened**: which side of the window it opens to, how high it may be, and **how many columns the languages stand in** (as many as the room
 * is wide, and no more than they need: with a few languages one column, with thirty two or three), so the list is always whole inside the window and scrolls only where there is no room for more columns.
 */
export class LanguagePopup {
  readonly open = signal(false);
  readonly room = signal<LanguageRoom>({ classes: '', height: 0, columns: 1 });

  constructor(
    private readonly host: () => HTMLElement,
    private readonly edge: () => LanguageEdge,
    private readonly count: () => number,
  ) {}

  /** The list is opened (its room is seen then) or closed. */
  toggle(): void {
    if (!this.open()) this.room.set(this.measure());
    this.open.update((open) => !open);
  }

  close(): void {
    this.open.set(false);
  }

  /** A press outside closes a list that lies over the page (in a row of a menu it is part of the menu and stays). */
  pressedElsewhere(event: Event): void {
    if (this.edge() && this.open() && !this.host().contains(event.target as Node)) this.close();
  }

  /**
   * From the button of a bar the list opens away from the edge of the bar and towards the side of the window with the most room (a button high up opens its list downwards, one low down upwards). A field of a
   * page does the same. In a floating menu the list is part of the menu, which may be no higher than the window: where that leaves it too little, it lies over the menu itself.
   */
  private measure(): LanguageRoom {
    const element = this.host();
    const box = element.getBoundingClientRect();
    const low = box.top + box.height / 2 > window.innerHeight / 2;
    const rightHalf = box.left + box.width / 2 > window.innerWidth / 2;
    const across = rightHalf ? 'end-0' : 'start-0';
    const down = low ? 'bottom-0' : 'top-0';
    const upDown = low ? box.bottom : window.innerHeight - box.top;
    const sideways = rightHalf ? box.right : window.innerWidth - box.left; // the width the list has when it lies along the button
    const menu = element.parentElement?.getBoundingClientRect().height ?? 0;
    const edge = this.edge();
    const [classes, room, wide] =
      edge === 'top' ? [`top-100 ${across}`, window.innerHeight - box.bottom, sideways]
      : edge === 'bottom' ? [`bottom-100 ${across}`, box.top, sideways]
      : edge === 'left' ? [`start-100 ${down}`, upDown, window.innerWidth - box.right]
      : edge === 'right' ? [`end-100 ${down}`, upDown, box.left]
      : edge === 'field' ? [low ? `bottom-100 ${across}` : `top-100 ${across}`, low ? box.top : window.innerHeight - box.bottom, sideways]
      : window.innerHeight - menu - 8 >= 120 ? ['', window.innerHeight - menu, 0]
      : ['position-absolute bottom-0 start-0 end-0 z-3 bg-body border-top', menu, 0];
    // (a little room to the edge of the window; never so low that no language is seen)
    const height = Math.max(room - 8, 120);
    const rows = Math.max(1, Math.floor(height / tokenPx('--app-language-row', 2.25)));
    const fits = Math.max(1, Math.floor((wide - 8) / tokenPx('--app-language-column', 11)));
    return { classes, height, columns: wide ? Math.min(fits, Math.ceil(this.count() / rows)) : 1 };
  }
}
