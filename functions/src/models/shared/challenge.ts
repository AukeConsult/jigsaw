import { CutShapes } from './cut-shape';
import { JigsawSpec } from './jigsaw-settings';
import { PlayCut, PlaySpec, Plays } from './play';

/** The collection under an account that holds the challenges it made: `jigsaw-users/<account id>/challenges/<challenge id>`. */
export const CHALLENGES = 'challenges';

/** What a challenge keeps of one finished round: enough to show it as a result (who, how long). */
export interface ChallengeResult {
  id: string;
  userId: string;
  userName: string;
  startedAt: number;
  solvedAt: number;
  updatedAt: number;
  elapsedMs?: number;
  /** `false`: the round had no clock */
  timed?: false;
  /** the round is private (only in the summary of all the rounds, never in that of the public ones) */
  private?: true;
}

/** The finished rounds of a challenge, as far as a list needs them. */
export interface ChallengeSummary {
  /** how many finished rounds */
  count: number;
  /** the round a press on the card leads to: the round the challenge was made from when it is among them, else the one started first */
  leadId: string;
  /** when the latest of them was worked on (milliseconds since 1970): where the challenge stands in a list */
  lastAt: number;
  /** the best `Challenges.SHOWN`, the shortest time first */
  top: ChallengeResult[];
}

/**
 * **One challenge, a document** (`jigsaw-users/<ownerId>/challenges/<id>`, under the account that made it): **every challenge id has one** (`PlaySpec.challengeId`). It is made the first time the challenge is accepted, by the
 * account whose round it was taken from, and the id is the id of that round. **A challenge is always rounds with the same cut and the same difficulty** (and the same clock): that is its identity (`pieces`, `snapPercent`,
 * `timed`, `cut`), and a round that does not fit is never given the challenge (`Challenges.fits`). **A challenge is public or private as a whole** (`private`), and so is every round of it: the round it was made from decides,
 * and only the player who made it changes it afterwards. The rest is what the lists show, **worked out again from the rounds each time one of them is finished, deleted or made private or public, never counted up** (`Challenges.refreshed`).
 */
export interface ChallengeSpec {
  id: string;
  /** the account that made it (its UID): where the document is */
  ownerId: string;
  jigsawId: string;
  /** the number of pieces */
  pieces: number;
  /** the difficulty: the snap range in percent of the grid */
  snapPercent: number;
  timed: boolean;
  /** the cut of a round of a picture; none for a ready jigsaw, which is cut once for everybody */
  cut?: PlayCut;
  createdAt: number;
  /** **who sees the challenge**: the mode of the round it was made from, shared by every round of it, and what decides whether it is listed. Left out: a document from before this was kept; it is taken from that round when it is worked out. */
  private?: boolean;
  /** every finished round of the challenge, private ones too: what its players see */
  all?: ChallengeSummary;
  /** only the finished rounds that are public: what everybody's list shows */
  open?: ChallengeSummary;
  /** when the latest public round was worked on, **only while the challenge is public and there are two or more of them**: a challenge with it is in everybody's list, ordered by it (so the list is one question) */
  listedAt?: number;
}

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

/** The part of a jigsaw a challenge asks about. */
type JigsawOfChallenge = Pick<JigsawSpec, 'snapPercent' | 'lineWidth' | 'lineColor' | 'backColor' | 'timed'>;

/**
 * **Challenges**: the rules of the document and of the list that reads it. The server keeps the documents (`ChallengeBook`) and decides which of them the person may see; the rules are here: what makes the rounds one challenge,
 * who is first, what is kept of the finished rounds, which round the card leads to, and where in the list a challenge stands.
 * **Only a finished round takes part** (solved, with a piece moved, `updatedAt`): one that is going or only opened has no result to compare.
 */
export class Challenges {
  /** how many of the rounds of a challenge a card shows (the top three: the page of the challenge shows them all) */
  static readonly SHOWN = 3;
  /** how many finished rounds make a challenge that is listed: one round alone has nothing to be compared with */
  static readonly MIN = 2;

  /**
   * **A challenge is against the clock** (decided 2026-12-08): only a round with a clock, its own and the picture's, can be challenged, and a challenge made without one before that is taken by nobody and is in no list.
   */
  static timed(jigsaw: Pick<JigsawSpec, 'timed'> | null | undefined, play: Pick<PlaySpec, 'timed'>): boolean {
    return jigsaw?.timed !== false && play.timed !== false;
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

  /**
   * **The one button of a round of somebody else, where it is listed**. No list holds another's unfinished round (`Plays.worthListing`). A finished one that was against the clock has Take challenge (`take`: it leads to the challenge page,
   * `/play/challenge/…`, where the person presses to take it: **no card starts a game by itself**); else Play this (`play`: the usual page before the puzzle, where pieces and difficulty are chosen). A picture that may not be shared, or is in a package, is never taken from a list
   * (taking a challenge needs no package, so the button would give the picture away); Play this asks for the package as always.
   */
  static othersButton(play: Pick<PlaySpec, 'status' | 'updatedAt' | 'fresh' | 'timed'>, picture: { noShare?: boolean; untimed?: boolean; packaged?: boolean }): 'take' | 'play' {
    return Challenges.counts(play) && play.timed !== false && !picture.noShare && !picture.untimed && !picture.packaged ? 'take' : 'play';
  }

  /** **The whole challenge, for its page**: the finished rounds that carry its id, the shortest time first, all of them (a card shows only the top `SHOWN`). */
  static results(rounds: readonly PlaySpec[]): PlaySpec[] {
    return Challenges.ranked(rounds.filter(Challenges.counts));
  }

  /** The cut as a challenge keeps it: only the known fields. */
  private static cutOf(cut: PlayCut): PlayCut {
    return { columns: cut.columns, rows: cut.rows, grid: cut.grid, ...(CutShapes.kept(cut.shape) ? { shape: cut.shape } : {}) };
  }

  /** **What makes rounds one challenge**: the number of pieces, the difficulty (the round's own, else the picture's), the clock, and the cut of a round of a picture. A round that takes the challenge is started like the first (`Plays.startLike`). */
  static identityOf(jigsaw: JigsawOfChallenge, play: Pick<PlaySpec, 'total' | 'cut' | 'snapPercent' | 'timed' | 'overrides'>): Pick<ChallengeSpec, 'pieces' | 'snapPercent' | 'timed' | 'cut'> {
    return {
      pieces: play.total,
      snapPercent: Plays.effective(jigsaw, play).snapPercent,
      timed: Challenges.timed(jigsaw, play),
      ...(play.cut ? { cut: Challenges.cutOf(play.cut) } : {}),
    };
  }

  /** **Whether a round is of this challenge**: the same number of pieces, difficulty, clock and cut. The server refuses to give a challenge a round that is not. */
  static fits(challenge: Pick<ChallengeSpec, 'pieces' | 'snapPercent' | 'timed' | 'cut'>, jigsaw: JigsawOfChallenge, play: Pick<PlaySpec, 'total' | 'cut' | 'snapPercent' | 'timed' | 'overrides'>): boolean {
    const own = Challenges.identityOf(jigsaw, play);
    const [a, b] = [own.cut, challenge.cut];
    const sameCut = !a && !b ? true : !!a && !!b && a.columns === b.columns && a.rows === b.rows && a.grid === b.grid && CutShapes.of(a.shape) === CutShapes.of(b.shape);
    return own.pieces === challenge.pieces && own.snapPercent === challenge.snapPercent && own.timed === challenge.timed && sameCut;
  }

  /** The new document of a challenge taken from this round: its identity, and nothing of the results yet. */
  static made(id: string, ownerId: string, jigsaw: JigsawOfChallenge & Pick<JigsawSpec, 'id'>, play: Parameters<typeof Challenges.identityOf>[1], now: number): ChallengeSpec {
    return { id, ownerId, jigsawId: jigsaw.id, ...Challenges.identityOf(jigsaw, play), createdAt: now };
  }

  /** What is kept of a finished round. */
  static resultOf(play: PlaySpec, jigsaw?: { visibility?: string } | null): ChallengeResult {
    return {
      id: play.id,
      userId: play.userId,
      userName: play.userName,
      startedAt: play.startedAt,
      solvedAt: play.solvedAt ?? play.updatedAt ?? play.startedAt,
      updatedAt: Plays.lastActive(play),
      ...(play.elapsedMs !== undefined ? { elapsedMs: play.elapsedMs } : {}),
      ...(play.timed === false ? { timed: false as const } : {}),
      ...(Plays.isPrivate(play, jigsaw) ? { private: true as const } : {}),
    };
  }

  /** A kept result as a round, as the lists tell one (everything a card and the results of a challenge show). */
  static roundOf(challenge: ChallengeSpec, result: ChallengeResult): PlaySpec {
    return {
      id: result.id,
      jigsawId: challenge.jigsawId,
      userId: result.userId,
      userName: result.userName,
      status: 'solved',
      startedAt: result.startedAt,
      solvedAt: result.solvedAt,
      updatedAt: result.updatedAt,
      matched: challenge.pieces,
      total: challenge.pieces,
      storeWidth: 0,
      challengeId: challenge.id,
      challengeOwner: challenge.ownerId,
      overrides: {},
      ...(result.elapsedMs !== undefined ? { elapsedMs: result.elapsedMs } : {}),
      ...(result.timed === false ? { timed: false as const } : {}),
      ...(result.private ? { private: true as const } : {}),
    };
  }

  /**
   * The summary of these rounds of the challenge `id`: only the finished ones count, the best are kept, and the card leads to the round the challenge was made from when it is among them, else to the one started
   * first. None when no round is finished.
   */
  static summarize(id: string, rounds: readonly PlaySpec[], jigsaw?: { visibility?: string } | null): ChallengeSummary | undefined {
    const taken = rounds.filter(Challenges.counts);
    if (!taken.length) return undefined;
    const lead = taken.find((p) => p.id === id) ?? [...taken].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))[0];
    return { count: taken.length, leadId: lead.id, lastAt: Math.max(...taken.map(Plays.lastActive)), top: Challenges.ranked(taken).slice(0, Challenges.SHOWN).map((p) => Challenges.resultOf(p, jigsaw)) };
  }

  /** The mode of a challenge that has none kept: that of the round it was made from, else of the round of it that was started first. */
  static modeOf(id: string, rounds: readonly PlaySpec[], jigsaw?: { visibility?: string } | null): boolean {
    const first = rounds.find((p) => p.id === id) ?? [...rounds].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))[0];
    return !!first && Plays.isPrivate(first, jigsaw);
  }

  /**
   * **The document as it is after these rounds** (all the rounds that carry its id, read again whole: **it is worked out, never counted up**): the summary of the finished rounds, and of the public ones, and `listedAt`
   * while the challenge is public and two or more of the public ones are finished. A round of a private or hidden picture is private (`Plays.isPrivate`).
   */
  static refreshed(challenge: ChallengeSpec, jigsaw: { visibility?: string } | null, rounds: readonly PlaySpec[]): ChallengeSpec {
    const { all: _all, open: _open, listedAt: _listedAt, ...base } = challenge;
    const all = Challenges.summarize(challenge.id, rounds, jigsaw);
    const open = Challenges.summarize(challenge.id, rounds.filter((p) => !Plays.isPrivate(p, jigsaw)), jigsaw);
    const isPrivate = challenge.private ?? Challenges.modeOf(challenge.id, rounds, jigsaw);
    return { ...base, private: isPrivate, ...(all ? { all } : {}), ...(open ? { open } : {}), ...(!isPrivate && open && open.count >= Challenges.MIN ? { listedAt: open.lastAt } : {}) };
  }

  /** Whether the challenge is in everybody's list, as far as the document says: it is against the clock, public and has the rounds for it (the picture is asked besides). */
  static isListed(challenge: Pick<ChallengeSpec, 'listedAt' | 'private' | 'timed'>): boolean {
    return challenge.timed !== false && !challenge.private && challenge.listedAt !== undefined;
  }

  /** **The card of a challenge**: the summary of the rounds the person may see (`all` for one who is in it, `open` for everybody), shown as a list shows it. `mine`: the round of the one who asks that is their best in it. */
  static card(challenge: ChallengeSpec, summary: ChallengeSummary, mine?: string): ChallengeListing {
    return {
      jigsawId: challenge.jigsawId,
      pieces: challenge.pieces,
      snapPercent: challenge.snapPercent,
      leadId: summary.leadId,
      rounds: summary.top.map((r) => Challenges.roundOf(challenge, r)),
      more: Math.max(0, summary.count - Challenges.SHOWN),
      ...(mine ? { mine } : {}),
    };
  }

  /** How many finished games a card stands for, as the person may see them: the ones it shows and the ones it leaves out. */
  static gamesOf(card: Pick<ChallengeListing, 'rounds' | 'more'>): number {
    return card.rounds.length + card.more;
  }

  /** The document as it is stored: only the known fields (a document read from the database is made whole by `fromStored`). */
  static stored(challenge: ChallengeSpec): Omit<ChallengeSpec, 'id'> {
    const summary = (s: ChallengeSummary | undefined): ChallengeSummary | undefined => (s ? { count: s.count, leadId: s.leadId, lastAt: s.lastAt, top: s.top.map((r) => ({ ...r })) } : undefined);
    const all = summary(challenge.all);
    const open = summary(challenge.open);
    return {
      ownerId: challenge.ownerId,
      jigsawId: challenge.jigsawId,
      pieces: challenge.pieces,
      snapPercent: challenge.snapPercent,
      timed: challenge.timed,
      ...(challenge.cut ? { cut: Challenges.cutOf(challenge.cut) } : {}),
      createdAt: challenge.createdAt,
      ...(typeof challenge.private === 'boolean' ? { private: challenge.private } : {}),
      ...(all ? { all } : {}),
      ...(open ? { open } : {}),
      ...(typeof challenge.listedAt === 'number' ? { listedAt: challenge.listedAt } : {}),
    };
  }

  /** The challenge a document of the database is (the id is the id of the document), or none when it is not one. */
  static fromStored(id: string, data: unknown): ChallengeSpec | undefined {
    const d = data as Partial<ChallengeSpec> | undefined;
    if (!d || typeof d.ownerId !== 'string' || typeof d.jigsawId !== 'string' || typeof d.pieces !== 'number' || typeof d.snapPercent !== 'number') return undefined;
    return { id, ...(d as Omit<ChallengeSpec, 'id'>), timed: d.timed !== false, createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0 };
  }
}
