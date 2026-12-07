import { Challenges, JigsawSpec, PlaySpec, Plays } from "../models";
import type { ChallengeStore } from "./challenge-store";
import type { PlayStore } from "./plays";

// The challenges as the service keeps them: made the first time a challenge is accepted, and **worked out again from the rounds every time one of them is finished, deleted, or made private or public. Never counted up.**

/** Makes the challenges, and keeps what the lists show of them right. */
export class ChallengeBook {
  /** `plays` is the store itself, not the one that calls the book (`withChallenges`): writing the mark of a challenge on a round does not work the challenge out again. */
  constructor(
    private readonly plays: PlayStore,
    private readonly store: ChallengeStore,
    private readonly jigsawOf: (id: string) => Promise<JigsawSpec | null>,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * **The challenge a challenge taken from `other` is part of, made now when it is not there yet** (the first time a challenge is accepted): under the account whose round `other` is, with the id of that round, or the
   * challenge the round is part of already. The round is marked with its id and owner (`PlaySpec.challengeId`, `challengeOwner`). A round marked before the owner was kept gets the player of the round the challenge was made from.
   * **A challenge is always rounds with the same cut and difficulty**: `taking`, the round that would take the challenge, has to fit it (`Challenges.fits`); **none** when it does not, and nothing is marked.
   */
  async ensure(jigsaw: JigsawSpec, other: PlaySpec, taking: Parameters<typeof Challenges.fits>[2]): Promise<{ challengeId: string; challengeOwner: string } | null> {
    const marked = Plays.challengeOf(other);
    if (other.challengeId && !other.challengeOwner) marked.challengeOwner = (await this.plays.get(jigsaw.id, other.challengeId))?.play.userId ?? other.userId;
    const challenge = await this.store.create(Challenges.made(marked.challengeId, marked.challengeOwner, jigsaw, other, this.now()));
    if (!Challenges.fits(challenge, jigsaw, taking)) return null;
    if (other.challengeId !== marked.challengeId || other.challengeOwner !== marked.challengeOwner) {
      await this.plays.update(jigsaw.id, other.id, (cur) => ({ ...cur, play: { ...cur.play, ...marked } }));
    }
    return marked;
  }

  /**
   * **Works the challenge of this round out again** from the rounds that carry its id (all of them, read anew): the finished ones, the public ones, who is first and where it stands in the lists. A round that is in no challenge is
   * left alone. **A challenge with no round left is taken away**, and so is one whose picture is gone.
   */
  async refresh(play: Pick<PlaySpec, "challengeId" | "challengeOwner">): Promise<void> {
    if (!play.challengeId || !play.challengeOwner) return;
    const challenge = await this.store.get(play.challengeOwner, play.challengeId);
    if (!challenge) return;
    const [jigsaw, rounds] = await Promise.all([this.jigsawOf(challenge.jigsawId), this.plays.ofChallenge(challenge.jigsawId, challenge.id)]);
    if (!jigsaw || !rounds.length) return this.store.remove(challenge.ownerId, challenge.id);
    await this.store.put(Challenges.refreshed(challenge, jigsaw, rounds));
  }

  /** Takes away the challenges the rounds of this jigsaw are part of (the jigsaw is deleted). */
  async removeOfJigsaw(jigsawId: string): Promise<void> {
    for (const one of await this.plays.challenged(jigsawId)) if (one.challengeOwner) await this.store.remove(one.challengeOwner, one.challengeId);
  }

  /** Takes away the challenges an account made (the account is deleted). */
  removeOwnedBy(ownerId: string): Promise<void> {
    return this.store.removeOwnedBy(ownerId);
  }
}

/** Whether a change of a round can change the results of its challenge: it is finished before or after, and what the results say of it is not the same. */
function mattered(before: PlaySpec, after: PlaySpec): boolean {
  if (!before.challengeId && !after.challengeId) return false;
  if (before.status !== "solved" && after.status !== "solved") return false;
  return before.status !== after.status || !!before.private !== !!after.private || !!before.fresh !== !!after.fresh || before.userId !== after.userId || before.userName !== after.userName || before.elapsedMs !== after.elapsedMs || before.solvedAt !== after.solvedAt;
}

/**
 * **The plays with their challenges kept right**: a round that is finished (or no more finished), made private or public, renamed, or deleted works its challenge out again (`ChallengeBook.refresh`), and a jigsaw taken
 * away takes its challenges with it. Every route that changes a round goes through this, so none can forget. **A failure of the challenge is written to the log, not answered**: the round is saved all the same, and the
 * challenge is worked out again the next time one of its rounds changes.
 */
export function withChallenges(plays: PlayStore, book: ChallengeBook): PlayStore {
  const kept = async (what: Promise<void>): Promise<void> => {
    try {
      await what;
    } catch (err) {
      console.error("A challenge could not be worked out", err);
    }
  };
  return {
    ...plays,
    async update(jigsawId, playId, change) {
      let before: PlaySpec | undefined;
      let after: PlaySpec | undefined;
      const saved = await plays.update(jigsawId, playId, (cur) => {
        const next = change(cur);
        [before, after] = [cur.play, next.play];
        return next;
      });
      if (saved && before && after && mattered(before, after)) await kept(book.refresh(saved.play));
      return saved;
    },
    async remove(jigsawId, playId) {
      const was = plays.playOf ? await plays.playOf(jigsawId, playId) : ((await plays.get(jigsawId, playId))?.play ?? null);
      const removed = await plays.remove(jigsawId, playId);
      if (removed && was?.challengeId) await kept(book.refresh(was));
      return removed;
    },
    async removeAll(jigsawId) {
      await kept(book.removeOfJigsaw(jigsawId));
      await plays.removeAll(jigsawId);
    },
  };
}
