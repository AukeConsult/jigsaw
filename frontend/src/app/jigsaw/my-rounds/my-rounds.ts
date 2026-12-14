import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AuthService } from '../../logons/auth.service';
import { JigsawSpec } from '../../models/shared/jigsaw-settings';
import { Plays } from '../../models/shared/play';
import { clockOf } from '../duration';
import { JigsawCard } from '../jigsaw-card/jigsaw-card';
import { JigsawService } from '../jigsaw.service';
import { JigsawUserService } from '../jigsaw-user.service';
import { PlaysService, UserGame } from '../plays.service';
import { ReadAgain } from '../read-again';

/** What the band showed last for each account, kept while the app is open: the band is drawn from it at once when the home page opens again (it is read anew behind it), so it never goes away for a moment. */
const REMEMBERED = new Map<string, { going: UserGame[]; jigsaws: JigsawSpec[] }>();
/** a read that fails is tried again this many times, this long after the one before (ms) */
const RETRIES = 3;
const RETRY_MS = 1500;

/**
 * The band at the top of the app's list with the user's rounds that are not solved: the picture of each (press it to go straight on with the round, in the puzzle of the app), and under it, in tiny text, the time played. Scrolls sideways;
 * shows nothing when there are no rounds. **It must not get lost**: what it showed last is kept and shown at once, a read that fails is tried again and never blanks what is shown, a jigsaw that cannot be read is tried again (its round is not
 * left out for good), and it is read again when the account that plays changes, when the person comes back to the page and on Refresh.
 */
@Component({
  selector: 'app-my-rounds',
  imports: [DatePipe, TranslocoDirective, JigsawCard],
  providers: [provideTranslocoScope('jigsawHome')],
  templateUrl: './my-rounds.html',
  host: { '(window:resize)': 'update()', '(document:visibilitychange)': 'back()', '(window:focus)': 'back()' },
})
export class MyRounds {
  private readonly plays = inject(PlaysService);
  private readonly users = inject(JigsawUserService);
  private readonly jigsawService = inject(JigsawService);
  private readonly auth = inject(AuthService);
  private readonly again = inject(ReadAgain);

  /** the jigsaws of the open rounds, each read by itself (a round only names its jigsaw, so the cards are made from these) */
  private readonly jigsaws = signal<JigsawSpec[]>([]);
  /** the user's rounds that are not solved, newest first; null until they are read */
  private readonly going = signal<UserGame[] | null>(null);
  /** each round with its jigsaw (a round whose jigsaw is not in the list is left out) */
  protected readonly mine = computed(() => {
    const byId = new Map(this.jigsaws().map((j) => [j.id, j]));
    return (this.going() ?? []).flatMap((game) => {
      const jigsaw = byId.get(game.jigsaw.id);
      return jigsaw ? [{ game, jigsaw }] : [];
    });
  });

  protected readonly clock = clockOf;
  private readonly row = viewChild<ElementRef<HTMLElement>>('row');
  protected readonly canBack = signal(false);
  protected readonly canForward = signal(false);

  constructor() {
    // read when the band is made, again whenever another account plays, and when Refresh is pressed
    effect(() => {
      this.users.player();
      this.again.asked();
      untracked(() => void this.readRounds());
    });
    // the buttons are worked out again when the row is drawn or its cards change, and when the window is resized
    effect(() => {
      this.mine();
      this.row();
      queueMicrotask(() => this.update());
    });
  }

  /** which buttons are shown: one that way only when the row has more to show that way */
  protected update(): void {
    const el = this.row()?.nativeElement;
    if (!el) return;
    this.canBack.set(el.scrollLeft > 1);
    this.canForward.set(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }

  /** scrolls most of a screenful of the row, to the next cards (-1 back, 1 forward) */
  protected scroll(direction: -1 | 1): void {
    const el = this.row()?.nativeElement;
    el?.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  }

  /** the person came back to the page (another tab, the phone woken): what is shown may be old, so it is read again */
  protected back(): void {
    if (document.visibilityState === 'visible') void this.readRounds();
  }

  /** the reads that are going on: only the last one sets what is shown */
  private reading = 0;
  /** the account the band shows rounds of now */
  private shownFor: string | null = null;

  private async readRounds(): Promise<void> {
    const run = ++this.reading;
    await this.users.load();
    await this.auth.ready; // a sign-in of an earlier visit is restored first
    if (run !== this.reading) return;
    const me = this.users.player(); // the account that acts, or the guest of this device; nobody: no rounds of one's own
    if (!me) return void this.going.set([]);
    if (this.shownFor !== me) {
      // another account: nothing of the one before is shown for it
      this.shownFor = me;
      this.jigsaws.set([]);
      this.going.set(null);
    }
    const kept = REMEMBERED.get(me);
    if (kept && !this.going()) {
      this.jigsaws.set(kept.jigsaws);
      this.going.set(kept.going);
    }
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      if (attempt) await new Promise((done) => setTimeout(done, RETRY_MS));
      if (run !== this.reading) return;
      try {
        const open = (await this.plays.ofUser(me)).filter((g) => g.play.status !== 'solved');
        // the jigsaws of the rounds are read one by one, each once (not the whole list of jigsaws); one that cannot be read now is read again, and meanwhile the one read before is kept
        const known = new Map(this.jigsaws().map((j) => [j.id, j]));
        const ids = [...new Set(open.map((g) => g.jigsaw.id))];
        const read = await Promise.all(ids.map((id) => this.jigsawService.get(id).catch(() => known.get(id) ?? null)));
        if (run !== this.reading) return;
        const jigsaws = read.filter((j): j is JigsawSpec => !!j);
        const going = open.sort((a, b) => Plays.lastActive(b.play) - Plays.lastActive(a.play));
        this.jigsaws.set(jigsaws);
        this.going.set(going);
        REMEMBERED.set(me, { going, jigsaws });
        if (jigsaws.length === ids.length) return; // every round has its picture: done (else: try again for the jigsaws that could not be read)
      } catch {
        /* nothing shown is taken away: it is tried again */
      }
    }
  }
}
