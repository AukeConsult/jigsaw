import { getFirestore } from "firebase-admin/firestore";
import express from "express";
import { FollowKind, Followed, Follows, JIGSAW_FOLLOWS, JigsawFollow, JigsawSummary, JigsawUserSpec } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";
import { REASONS } from "../models/shared/reasons";

// Following: `/jigsaw-follows`. Who follows is said by the header `X-Jigsaw-User`, and only the follower is told what they follow. GET / gives the follows of who asks, PUT /:kind/:targetId follows an
// account or a picture, and DELETE /:kind/:targetId stops. GET /shown gives what the page Following lists.

/** Where the follows are kept (Firestore in the app, a small fake in the tests). */
export interface FollowStore {
  /** what an account follows */
  list(userId: string): Promise<JigsawFollow[]>;
  add(follow: JigsawFollow): Promise<void>;
  remove(userId: string, kind: FollowKind, targetId: string): Promise<void>;
  /** the account is deleted: what it followed goes */
  removeAllBy(userId: string): Promise<void>;
  /** a picture or an account is deleted: every follow of it goes, whoever followed */
  removeAllOf(targetId: string): Promise<void>;
}

/** The follows in the Firestore collection `jigsaw-follows`. */
export function firestoreFollowStore(): FollowStore {
  const collection = () => getFirestore().collection(JIGSAW_FOLLOWS);
  const removeWhere = async (field: "userId" | "targetId", value: string): Promise<void> => {
    const snap = await collection().where(field, "==", value).select().get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  };
  return {
    async list(userId) {
      const snap = await collection().where("userId", "==", userId).get();
      return snap.docs.map((d) => d.data() as JigsawFollow);
    },
    async add(follow) {
      await collection().doc(Follows.idOf(follow.userId, follow.kind, follow.targetId)).set(follow);
    },
    async remove(userId, kind, targetId) {
      await collection().doc(Follows.idOf(userId, kind, targetId)).delete();
    },
    removeAllBy: (userId) => removeWhere("userId", userId),
    removeAllOf: (targetId) => removeWhere("targetId", targetId),
  };
}

/** What the routes need to know from the app. */
export interface FollowDeps {
  userExists(userId: string): Promise<boolean>;
  /** whether it is there to follow: an account with a name, or a picture of somebody else that is public or owner public and in no package */
  mayFollow(kind: FollowKind, targetId: string, userId: string): Promise<boolean>;
  /** of what is followed, what can still be seen: the accounts and the pictures */
  shown(followed: Followed): Promise<{ accounts: Pick<JigsawUserSpec, "id" | "name" | "username" | "pictureAt">[]; pictures: JigsawSummary[] }>;
  now: () => number;
}

export function jigsawFollowsRouter(store: FollowStore, deps: FollowDeps): express.Router {
  const router = apiRouter();

  /** who asks, when it is a user that exists */
  const userOf = async (req: express.Request, res: express.Response): Promise<string | null> => {
    const userId = askerOf(req);
    const error = Follows.error(userId, "picture", "x"); // only the user is looked at here
    if (error) {
      bad(res, error, 401);
      return null;
    }
    if (!(await deps.userExists(userId as string))) {
      bad(res, "No such account: choose an account first.", 404);
      return null;
    }
    return userId as string;
  };

  router.get("/", async (req, res) => {
    const userId = await userOf(req, res);
    if (!userId) return;
    const { accounts, pictures } = Follows.of(await store.list(userId));
    res.json({ accounts: [...accounts], pictures: [...pictures] });
  });

  router.get("/shown", async (req, res) => {
    const userId = await userOf(req, res);
    if (userId) res.json(await deps.shown(Follows.of(await store.list(userId))));
  });

  router.put("/:kind/:targetId", async (req, res) => {
    const userId = await userOf(req, res);
    if (!userId) return;
    const { kind, targetId } = req.params;
    const wrong = Follows.error(userId, kind, targetId);
    if (wrong) return bad(res, wrong);
    if (!(await deps.mayFollow(kind as FollowKind, targetId, userId))) return bad(res, REASONS.noJigsaw, 404);
    await store.add(Follows.stored(userId, kind as FollowKind, targetId, deps.now()));
    res.status(204).end();
  });

  router.delete("/:kind/:targetId", async (req, res) => {
    const userId = await userOf(req, res);
    if (!userId) return;
    const { kind, targetId } = req.params;
    const wrong = Follows.error(userId, kind, targetId);
    if (wrong) return bad(res, wrong);
    await store.remove(userId, kind as FollowKind, targetId); // taking away what is not there is fine
    res.status(204).end();
  });

  return router;
}
