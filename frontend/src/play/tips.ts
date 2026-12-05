import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { isBoolean, preferenceSignal } from '../app/core/preferences';
import { TIP_STEPS, TipId, TipStep, TipTours } from '../app/models/shared/tip-tour';
import { tipsOfRoute } from './play-route';


/** how long the bar waits for what the first tip points at to be drawn (ms), so the first tip is the first of the tour and the bar does not change as the page is drawn */
const SETTLE_MS = 1500;

/** the element a tip points at, when it is on the screen */
const elementOf = (target: string): HTMLElement | null => {
  const found = document.querySelector<HTMLElement>(`[data-tip="${CSS.escape(target)}"]`);
  return found && found.getClientRects().length > 0 ? found : null;
};

/** the room the ring has round what a tip points at (px): the ring is drawn 3 px outside the element, and its glow 4 px more, so a menu against the edge of the window keeps its ring whole by having the ring pulled inside */
const RING_EDGE = 6;

/** the box of the element, kept inside the window with room for the ring (an element at an edge of the window, a menu docked there, gets the ring over its own edge instead of cut off) */
const insideWindow = (box: DOMRect): DOMRect => {
  const left = Math.max(box.left, RING_EDGE);
  const top = Math.max(box.top, RING_EDGE);
  const right = Math.min(box.right, window.innerWidth - RING_EDGE);
  const bottom = Math.min(box.bottom, window.innerHeight - RING_EDGE);
  return new DOMRect(left, top, Math.max(right - left, 0), Math.max(bottom - top, 0));
};

/**
 * **The tips**: a short tour of the page that is open, one tip at a time, shown on top of the screen (`play-tips`) on every page **until the person ticks it off**: it is there to make sure they understand the basics of the app,
 * so there is no closing it for a while and the tour has no end (after the last tip comes the first). The rules are `TipTours`; this keeps what the person did.
 * **Ticked off is kept on this device for good** (`play.tipsOff`, rule 12 of `CLAUDE.md`; never with the account, so it is the same in this browser and nothing else).
 */
@Injectable({ providedIn: 'root' })
export class Tips {
  private readonly router = inject(Router);

  /** the tips are ticked off: never shown on this device until they are turned on again in the preferences */
  readonly off = preferenceSignal('play.tipsOff', false, isBoolean);
  /** the tour of the page that is open */
  private readonly page = signal<string | undefined>(undefined);
  /** what the first tip points at is not drawn yet (the menu waits for the account to be read) but has been given time to be: the bar does not wait for it, it shows the first tip of the tour at once and the ring comes when the element is there */
  private readonly waiting = signal(true);
  /** what the first tip of the tour points at */
  private firstTarget: string | undefined;
  private settling = 0;
  /** counts the looks at the page (the elements a tip points at come and go while a page is drawn) */
  private readonly looked = signal(0);
  private readonly shownId = signal<TipId | undefined>(undefined);
  /** where the element of the tip is on the screen now */
  readonly rect = signal<DOMRect | null>(null);

  /** a tour could be on the screen: it is looked at again and again (the page draws its elements a little after it opens) */
  readonly active = computed(() => !this.off() && TipTours.has(this.page()));
  /** the tips of the tour that can be shown now */
  readonly steps = computed<readonly TipId[]>(() => {
    this.looked();
    const waiting = this.waiting();
    return this.active() ? TipTours.steps(this.page(), (target) => !!elementOf(target) || (waiting && target === this.firstTarget)) : [];
  });
  readonly visible = computed(() => TipTours.shown(this.off(), this.steps()));
  /** the tip on the screen */
  readonly step = computed(() => {
    const steps = this.steps();
    return steps[TipTours.indexOf(steps, this.shownId())];
  });
  readonly info = computed<TipStep | undefined>(() => (this.step() ? TIP_STEPS[this.step() as TipId] : undefined));
  readonly position = computed(() => TipTours.indexOf(this.steps(), this.shownId()) + 1);
  readonly isFirst = computed(() => this.position() <= 1);

  constructor() {
    const here = () => {
      this.page.set(tipsOfRoute(this.router));
      this.shownId.set(undefined);
      this.settle();
    };
    here();
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(here);
    // the page is looked at every half second while a tour could be shown
    effect((onCleanup) => {
      if (!this.active()) return this.rect.set(null);
      const timer = setInterval(() => this.look(), 500);
      onCleanup(() => clearInterval(timer));
    });
    // the ring follows the element of the tip, and the page scrolls to it when the tip is a new one
    let last: TipId | undefined;
    effect(() => {
      const id = this.step();
      this.looked();
      const target = id ? (TIP_STEPS[id] as TipStep).target : undefined;
      const el = target ? elementOf(target) : null;
      if (el && id !== last) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      last = id;
      this.rect.set(el ? insideWindow(el.getBoundingClientRect()) : null);
    });
  }

  /** the bar shows at once with the first tip of the tour; what that tip points at is given `SETTLE_MS` to be drawn (frame by frame), and counts as there meanwhile, so the tour does not change as the page is drawn */
  private settle(): void {
    const run = ++this.settling;
    const first = TipTours.first(this.page());
    this.firstTarget = first ? (TIP_STEPS[first] as TipStep).target : undefined;
    const target = this.firstTarget;
    this.waiting.set(!!target && !elementOf(target));
    const started = performance.now();
    const check = () => {
      if (run !== this.settling) return;
      if (!target || elementOf(target) || performance.now() - started > SETTLE_MS) {
        this.waiting.set(false);
        this.look();
      } else requestAnimationFrame(check);
    };
    check();
  }

  /** looks at the page again (a scroll, a resize, the clock) */
  look(): void {
    this.looked.update((n) => n + 1);
  }

  next(): void {
    this.shownId.set(TipTours.next(this.steps(), this.step()));
  }

  back(): void {
    const before = TipTours.previous(this.steps(), this.step());
    if (before) this.shownId.set(before);
  }

  /** the button of the info menu: the tips are on again, and the tour of this page begins at its first tip */
  review(): void {
    this.off.set(false);
    this.shownId.set(undefined);
    this.settle();
  }

  /** the choice "Don't show these tips again", and the switch of the preferences */
  setOff(off: boolean): void {
    this.off.set(off);
  }
}
