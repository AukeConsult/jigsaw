import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { readPreference, writePreference } from '../../core/preferences';
import { CutShape, CutShapes, DEFAULT_CUT_SHAPE } from '../../models/shared/cut-shape';
import { JigsawCut } from '../../models/shared/jigsaw';
import { CutShapeChoice } from '../cut-shape-choice/cut-shape-choice';
import { JigsawSpec } from '../../models/shared/jigsaw-settings';
import { Plays, PlayChoice } from '../../models/shared/play';
import { SNAP_LEVELS, snapPercentOf } from '../snap-level';

/** What a person chose last time for a round of a picture, kept on this device (rule 12): the number of pieces and the difficulty. */
const ROUND_DEFAULTS_KEY = 'jigsaw.roundDefaults';
interface RoundDefaults {
  pieces: number;
  snapPercent: number;
  /** whether the round is timed (a choice kept before there was one has none: timed) */
  timed?: boolean;
  /** `true`: the round is private (a choice kept before there was one has none: public) */
  private?: boolean;
  /** the shape of the pieces (none: classic) */
  cutShape?: CutShape;
}
const isRoundDefaults = (v: unknown): v is RoundDefaults => !!v && typeof v === 'object' && Number.isInteger((v as RoundDefaults).pieces) && (v as RoundDefaults).pieces > 0 && SNAP_LEVELS.some((l) => l.percent === (v as RoundDefaults).snapPercent) && ((v as RoundDefaults).timed === undefined || typeof (v as RoundDefaults).timed === 'boolean') && ((v as RoundDefaults).cutShape === undefined || CutShapes.is((v as RoundDefaults).cutShape));
const FIRST_TIME: RoundDefaults = { pieces: 24, snapPercent: 25 };

/** Whether the person chose a private round last time: a round that is started without this choice being shown (a challenge) is kept as private as that. */
export const privateLastTime = (): boolean => readPreference(ROUND_DEFAULTS_KEY, FIRST_TIME, isRoundDefaults).private === true;

/**
 * The choice at the start of a round of a picture: the number of pieces (the numbers that fit the shape of the picture, `JigsawCut.pieceChoices`; the sizes the person has solved are left out
 * of the choice) and the difficulty. It starts as the person chose last time (`jigsaw.roundDefaults`), and every choice is kept as it is made (also when the round is then not started). It only says what was chosen:
 * the page starts the round.
 */
@Component({
  selector: 'app-round-choice',
  imports: [FormsModule, TranslocoDirective, CutShapeChoice],
  providers: [provideTranslocoScope('jigsawPage'), provideTranslocoScope('jigsawLevels'), provideTranslocoScope('jigsawNew')],
  templateUrl: './round-choice.html',
})
export class RoundChoice {
  readonly jigsaw = input.required<JigsawSpec>();
  /** the numbers of pieces the person has solved this picture at (not offered again) */
  readonly solved = input<readonly number[]>([]);
  readonly busy = input(false);
  /** who sees the round is asked (not of somebody without a name: their rounds are private) */
  readonly askWho = input(true);
  /** nor for a private or hidden picture: its rounds are private */
  protected readonly asks = computed(() => this.askWho() && !Plays.onlyPrivate(this.jigsaw()));

  readonly chosen = output<PlayChoice>();
  readonly cancelled = output<void>();

  /** the difficulties, the easiest first (the order of the pills, and of their colours) */
  protected readonly levels = [...SNAP_LEVELS].reverse();
  /** where the pill with this place in a row of `of` is on the scale from easy (0) to hard (1): it gives the pill its colour */
  protected scale(index: number, of: number): number {
    return of > 1 ? index / (of - 1) : 0;
  }
  /** the numbers of pieces offered for the shape of this picture, the smallest first (the key is `columns x rows`) */
  protected readonly options = computed(() => JigsawCut.pieceChoices(this.jigsaw().width, this.jigsaw().height).map((c) => ({ ...c, key: `${c.columns}x${c.rows}`, solved: this.solved().includes(c.count) })));

  private readonly last = readPreference(ROUND_DEFAULTS_KEY, FIRST_TIME, isRoundDefaults);
  /** the number of pieces the person picked in the list (none yet: the nearest offered to the last choice that was not solved is shown) and the difficulty in percent */
  private readonly picked = signal<string | null>(null);
  protected readonly snapPercent = signal(this.last.snapPercent);
  /** whether the round has a clock (it starts as it was last time, and as the picture says if it has none) */
  private readonly timedPicked = signal<boolean | null>(null);
  protected readonly timed = computed(() => this.timedPicked() ?? (this.last.timed !== false && this.jigsaw().timed !== false));

  /** whether the round is private (it starts as it was last time) */
  private readonly privatePicked = signal<boolean | null>(null);
  protected readonly isPrivate = computed(() => this.privatePicked() ?? this.last.private === true);

  /** the shape of the pieces, as it was last time */
  protected readonly cutShape = signal<CutShape>(this.last.cutShape ?? DEFAULT_CUT_SHAPE);

  protected setCutShape(shape: CutShape): void {
    this.cutShape.set(shape);
    this.remember();
  }

  protected setPrivate(on: boolean): void {
    this.privatePicked.set(on);
    this.remember();
  }

  protected setTimed(on: boolean): void {
    this.timedPicked.set(on);
    this.remember();
  }
  protected readonly key = computed(() => {
    if (this.picked()) return this.picked()!;
    const near = Plays.choiceNear(this.options(), this.last.pieces, this.solved());
    return near ? `${near.columns}x${near.rows}` : '';
  });

  protected setPieces(key: string): void {
    this.picked.set(key);
    this.remember();
  }

  protected readonly selected = computed(() => this.options().find((o) => o.key === this.key()) ?? null);
  protected readonly canStart = computed(() => !!this.selected() && !this.selected()!.solved && !this.busy());

  protected setLevel(key: string): void {
    const percent = snapPercentOf(key);
    if (percent !== null) this.snapPercent.set(percent);
    this.remember();
  }

  /** What is chosen now is kept on the device for the next time. */
  private remember(): void {
    writePreference(ROUND_DEFAULTS_KEY, { pieces: this.selected()?.count ?? this.last.pieces, snapPercent: this.snapPercent(), ...(this.timed() ? {} : { timed: false }), ...(this.isPrivate() ? { private: true } : {}), ...(CutShapes.kept(this.cutShape()) ? { cutShape: this.cutShape() } : {}) } satisfies RoundDefaults);
  }

  protected level(): string {
    return SNAP_LEVELS.find((l) => l.percent === this.snapPercent())?.key ?? 'medium';
  }

  protected go(): void {
    const o = this.selected();
    if (!o || !this.canStart()) return;
    this.remember();
    this.chosen.emit({ columns: o.columns, rows: o.rows, snapPercent: this.snapPercent(), ...(this.timed() ? {} : { timed: false }), ...(this.isPrivate() ? { private: true } : {}), ...(CutShapes.kept(this.cutShape()) ? { cutShape: this.cutShape() } : {}) });
  }
}
