import { createHash, randomInt } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { LinkCodes } from "../models";

const LINK_CODES = "jigsaw-link-codes";

// The link code: how a second login is verified for a user that a first login is verified for. The person signed in with the first login makes a code (shown to them, and as a link), signs in with the second
// and gives it. **The code is all that is given: it says which user it is for.** A code works once and runs out after `LinkCodes.MINUTES` minutes; only its hash is kept, and a user has one code at a time
// (a new one takes the old one away).

/** Where the codes are kept (Firestore in the app, memory in the tests). */
export interface LinkCodeStore {
  /** Keeps this hash as the code of the user until `expiresAt` (milliseconds); any code the user had before is gone. */
  create(userId: string, hash: string, expiresAt: number): Promise<void>;
  /** Uses the code: the user it is for, or null when it is nobody's or has run out (it is taken away either way when it is found). */
  consume(hash: string, now: number): Promise<string | null>;
  /** Takes away the code of a user (the user is deleted). */
  removeOf(userId: string): Promise<void>;
}

/** A new code: random letters and digits that are not mistaken for each other. */
export function newCode(): string {
  return Array.from({ length: LinkCodes.LENGTH }, () => LinkCodes.ALPHABET[randomInt(LinkCodes.ALPHABET.length)]).join("");
}

/** What is kept of a code. */
export const hashOf = (code: string): string => createHash("sha256").update(LinkCodes.normalise(code)).digest("hex");

/** The codes by their hash, each saying its user: `jigsaw-link-codes/<hash>` (`{userId, expiresAt}`). */
export function firestoreLinkCodes(): LinkCodeStore {
  const codes = () => getFirestore().collection(LINK_CODES);
  const ofUser = async (userId: string) => (await codes().where("userId", "==", userId).get()).docs;
  return {
    async create(userId, hash, expiresAt) {
      const batch = getFirestore().batch();
      for (const old of await ofUser(userId)) batch.delete(old.ref);
      batch.set(codes().doc(hash), { userId, expiresAt });
      await batch.commit();
    },
    async consume(hash, now) {
      const ref = codes().doc(hash);
      return getFirestore().runTransaction(async (tx) => {
        const doc = await tx.get(ref);
        if (!doc.exists) return null;
        tx.delete(ref);
        return Number(doc.data()?.expiresAt) > now ? String(doc.data()?.userId) : null;
      });
    },
    async removeOf(userId) {
      await Promise.all((await ofUser(userId)).map((old) => old.ref.delete()));
    },
  };
}
