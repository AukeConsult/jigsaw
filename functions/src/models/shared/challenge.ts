import { JigsawSpec } from './jigsaw-settings';
import { PlaySpec, Plays } from './play';

/** One challenge as the list of challenges shows it: the rounds of it, the shortest time first. */
export interface ChallengeListing {
  jigsawId: string;
  /** what makes the rounds one challenge: the number of pieces, and the difficulty (the snap range in percent of the grid) */
  pieces: number;
  snapPercent: number;
  /** the round a press on the card leads to, as the challenge page of that round (`/play/challenge/:jigsawId/:leadId`) */
  leadId: string;
  /** the rounds that are shown, the best first, at most `Challenges.SHOWN` */
  rounds: PlaySpec[];
  /** how many more rounds the challenge has than are shown */
  more: number;
  /** the round of the one who asks that has the best result in the challenge (not given when they have none in it): the one their Challenge button shares */
  mine?: string;
}

/**
 * **Challenges as a list**: **the rounds of one picture with the same number of pieces and the same difficulty are one challenge**, shown as one card (the id the rounds linked by the Challenge button share, `PlaySpec.challengeId`, is not what
 * groups them: such rounds are of the same size and difficulty anyway; it is what lets a **private** round into the challenge of its players, `inCircle`). **A challenge is two rounds or more**: one round alone has nothing to be compared with. The rules of the list are here (what is one challenge, who is first, which round the card leads to, and where in
 * the list a challenge stands); the server reads the rounds and decides which of them the person may see (`Plays.listedPublic` for the public list; for the list of their own also their own rounds and the circle), and gives them to these as they are.
 * **Only a finished round takes part** (solved, with a piece moved in it, `updatedAt`): one that is going or only opened has no result to compare.
 */
export class Challenges {
  /** how many of the rounds of a challenge a card shows (the top three: the page of the challenge shows them all) */
  static readonly SHOWN = 3;
  /** how many rounds make a challenge */
  static readonly MIN = 2;
  /**
   * **The fields of a round the list of challenges needs, and no others**: the database is asked for these only (`select`), so the cut, the look, the login and the width of the store, which a round holds too, are not read. They are what is told of a round on a
   * card, and what decides whether it is listed (`Plays.listedPublic`), of one challenge (`same`) and in what order (`ranked`, `head`). A round read with only these is made whole with the defaults of `Plays.stored`.
   */
  static readonly FIELDS = ['userId', 'userName', 'status', 'startedAt', 'updatedAt', 'solvedAt', 'matched', 'total', 'elapsedMs', 'timed', 'snapPercent', 'private', 'fresh', 'challengeId'] as const;

  /** Whether two rounds of one jigsaw are of one challenge: the same number of pieces and the same difficulty (the round's own, or else the jigsaw's). */
  static same(jigsaw: Pick<JigsawSpec, 'snapPercent' | 'lineWidth' | 'lineColor' | 'backColor'>, a: PlaySpec, b: PlaySpec): boolean {
    return a.total === b.total && Plays.effective(jigsaw, a).snapPercent === Plays.effective(jigsaw, b).snapPercent;
  }

  /**
   * The rounds in the order of their results: **the shortest time first** (a round with no time, an untimed one or one from before the clock, after those with a time, and among themselves the one solved first first).
   * The same round always comes in the same place.
   */
  static ranked(rounds: readonly PlaySpec[]): PlaySpec[] {
    return [...rounds].sort((a, b) => (a.elapsedMs ?? Infinity) - (b.elapsedMs ?? Infinity) || (a.solvedAt ?? a.startedAt) - (b.solvedAt ?? b.startedAt) || a.id.localeCompare(b.id));
  }

  /** Whether the round takes part in a challenge: it is finished (solved), a piece has been moved in it and it is not only opened. */
  static counts(play: Pick<PlaySpec, 'status' | 'updatedAt' | 'fresh'>): boolean {
    return play.status === 'solved' && play.updatedAt !== undefined && !play.fresh;
  }

  /** The finished rounds, and no others, when there are enough of them to make a challenge. */
  static taken(rounds: readonly PlaySpec[]): PlaySpec[] {
    const taken = rounds.filter(Challenges.counts);
    return taken.length >= Challenges.MIN ? taken : [];
  }

  /**
   * **The whole challenge of a round, for its page**: the finished rounds among `seen` that are of the same number of pieces and difficulty as `lead`, the shortest time first, all of them (a card shows only the top `SHOWN`). The lead round is
   * in it when it is finished; `seen` is what the asker may see, which the server decides (`Plays.listedPublic`, their own, and the circle). One round alone is a result too: the page of a challenge is for whoever holds the id of a round.
   */
  static results(jigsaw: Pick<JigsawSpec, 'snapPercent' | 'lineWidth' | 'lineColor' | 'backColor'>, lead: PlaySpec, seen: readonly PlaySpec[]): PlaySpec[] {
    return Challenges.ranked(seen.filter((p) => Challenges.counts(p) && Challenges.same(jigsaw, p, lead)));
  }

  /**
   * **Whether a round is in the circle of a challenge**: it shares its `challengeId` (every round linked by the Challenge button has the same one, also the first, whose own id it is), so a friend's private round is shown in the
   * challenge it is in, to those in it. `circle` are the ids that name the challenge for the person (the `challengeId` of their rounds in it and their rounds' own ids, which others may name); none: nobody is in a circle.
   */
  static inCircle(play: Pick<PlaySpec, 'id' | 'challengeId'>, circle: ReadonlySet<string>): boolean {
    return circle.has(play.id) || (!!play.challengeId && circle.has(play.challengeId));
  }

  /** The ids that name the challenge of these rounds, as `inCircle` asks for them: the ids of the rounds and the `challengeId` they carry. */
  static circleOf(rounds: readonly Pick<PlaySpec, 'id' | 'challengeId'>[]): Set<string> {
    return new Set(rounds.flatMap((p) => (p.challengeId ? [p.id, p.challengeId] : [p.id])));
  }

  /**
   * The round that puts the challenge in its place in a list read the last worked on first: the one worked on last of those that take part (an equal time goes to the greater id); none when the rounds are not a challenge. **A challenge
   * stands where its latest round does, and is listed once**: in a list read a batch at a time it is taken when that round is met, and the older rounds of it, met later, are left out.
   */
  static head(rounds: readonly PlaySpec[]): PlaySpec | undefined {
    return Challenges.taken(rounds).reduce<PlaySpec | undefined>((best, p) => (!best || Plays.lastActive(p) > Plays.lastActive(best) || (Plays.lastActive(p) === Plays.lastActive(best) && p.id > best.id) ? p : best), undefined);
  }

  /**
   * The challenge these rounds make (all of one jigsaw, of one size and difficulty, those the person may see), or none when they are not a challenge. **The card leads to the round the others were taken from** (the round whose
   * id is the `challengeId` of the rest) **when it is among them, else to the one started first**: a round the person may not see is never named. **`me`, who asks: when they are one of the players their best round is `mine`**, so
   * the card can offer them to share the challenge by it (it may be a round not among the few shown).
   */
  static listing(jigsaw: Pick<JigsawSpec, 'id' | 'snapPercent' | 'lineWidth' | 'lineColor' | 'backColor'>, rounds: readonly PlaySpec[], me?: string): ChallengeListing | undefined {
    const taken = Challenges.taken(rounds);
    if (!taken.length) return undefined;
    const lead = taken.find((p) => taken.some((o) => o.challengeId === p.id)) ?? [...taken].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))[0];
    const ranked = Challenges.ranked(taken);
    const mine = me ? ranked.find((p) => p.userId === me)?.id : undefined;
    return { jigsawId: jigsaw.id, pieces: lead.total, snapPercent: Plays.effective(jigsaw, lead).snapPercent, leadId: lead.id, rounds: ranked.slice(0, Challenges.SHOWN), more: Math.max(0, ranked.length - Challenges.SHOWN), ...(mine ? { mine } : {}) };
  }
}
