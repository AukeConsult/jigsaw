import { getFirestore } from "firebase-admin/firestore";
import { CHALLENGES, ChallengeSpec, Challenges, JIGSAW_USERS } from "../models";

// The challenges: one document each, **under the account that made it**, `jigsaw-users/<account id>/challenges/<challenge id>`. Every challenge id has one (`PlaySpec.challengeId`, `ChallengeSpec`).

/** Where the challenges are kept (Firestore in the app, memory in the tests). */
export interface ChallengeStore {
  get(ownerId: string, id: string): Promise<ChallengeSpec | null>;
  /** Makes the challenge when it is not there yet, in one step (two who accept at the same moment make one); gives the one that is there. */
  create(challenge: ChallengeSpec): Promise<ChallengeSpec>;
  /** Writes the whole document. */
  put(challenge: ChallengeSpec): Promise<void>;
  /** These challenges, those that are there (one question, not one for each). */
  many(refs: readonly { ownerId: string; id: string }[]): Promise<ChallengeSpec[]>;
  /**
   * The challenges that are in everybody's list (`listedAt`), the latest first: at most `limit` of those worked on before `before` (milliseconds since 1970; all when left out). One question over the challenges of every
   * account (it needs the index of `challenges.listedAt` over the whole collection group, see `firestore.indexes.json`).
   */
  listed(limit: number, before?: number): Promise<ChallengeSpec[]>;
  remove(ownerId: string, id: string): Promise<void>;
  /** takes all the challenges of an account away (the account is deleted) */
  removeOwnedBy(ownerId: string): Promise<void>;
}

/** The challenges in the subcollection of the account that made them. */
export function firestoreChallengeStore(): ChallengeStore {
  const db = () => getFirestore();
  const of = (ownerId: string) => db().collection(JIGSAW_USERS).doc(ownerId).collection(CHALLENGES);
  const read = (d: FirebaseFirestore.DocumentSnapshot): ChallengeSpec[] => {
    const made = d.exists ? Challenges.fromStored(d.id, d.data()) : undefined;
    return made ? [made] : [];
  };
  const store: ChallengeStore = {
    async get(ownerId, id) {
      return read(await of(ownerId).doc(id).get())[0] ?? null;
    },
    async create(challenge) {
      try {
        await of(challenge.ownerId).doc(challenge.id).create(Challenges.stored(challenge));
        return challenge;
      } catch (err) {
        if ((err as { code?: number }).code !== 6) throw err; // 6: it is there already (made by somebody who accepted at the same moment)
        return (await store.get(challenge.ownerId, challenge.id)) ?? challenge;
      }
    },
    async put(challenge) {
      await of(challenge.ownerId).doc(challenge.id).set(Challenges.stored(challenge));
    },
    async many(refs) {
      if (!refs.length) return [];
      return (await db().getAll(...refs.map((r) => of(r.ownerId).doc(r.id)))).flatMap(read);
    },
    async listed(limit, before) {
      const all = db().collectionGroup(CHALLENGES).orderBy("listedAt", "desc");
      const snap = await (before === undefined ? all : all.where("listedAt", "<", before)).limit(limit).get();
      // only the `challenges` under an account of the jigsaw (another app of the project may have a collection of that name)
      return snap.docs.filter((d) => d.ref.parent.parent?.parent.id === JIGSAW_USERS).flatMap(read);
    },
    async remove(ownerId, id) {
      await of(ownerId).doc(id).delete();
    },
    async removeOwnedBy(ownerId) {
      await db().recursiveDelete(of(ownerId));
    },
  };
  return store;
}
