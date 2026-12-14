import express from "express";
import { Anonymous, JigsawLanguages, JigsawUserSpec, JigsawUsers } from "../models";
import type { UserStore } from "./jigsaw-users";
import { addressOf, Brake } from "../common/brake";
import { apiRouter, bad } from "../common/http";
import { REASONS } from "../models/shared/reasons";

// Making the account of a visitor who has not given a name (`models/shared/anonymous.ts`): an account that is not verified like any other, with an empty name and alias. The ones that are not used for long are removed,
// with all they have: a few each time a new one is made, and one that is asked for after its time.

/** The most accounts removed when a new one is made: the old ones go a few at a time, so no function of its own is needed. */
const SWEEP_MAX = 3;
/** The most accounts one address can make in an hour, and all addresses together, on one instance of the function (so it is a brake, not an exact limit). */
const PER_ADDRESS = 20;
const PER_INSTANCE = 500;
export interface AnonymousDeps {
  users: UserStore;
  /** takes away everything an account has: its pictures and rounds (before the account itself goes) */
  purge: (userId: string) => Promise<void>;
  /** what else is removed now and then, when an account is made (the guests of an earlier version) */
  sweep?: () => Promise<void>;
  now?: () => number;
  /** how long an unused account is kept (milliseconds) */
  keepMs: number;
}

/** Takes an account without a name away with all it has, unless somebody has locked it with a sign-in (then it is theirs). */
async function remove(deps: AnonymousDeps, account: JigsawUserSpec): Promise<boolean> {
  if (JigsawUsers.requiresLogon(account)) return false;
  await deps.purge(account.id);
  await deps.users.remove(account.id);
  return true;
}

/** In front of reading one account: one whose time is over is gone, also when no new account has been made since. */
export const expireAnonymous = (deps: AnonymousDeps): express.RequestHandler => async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const account = JigsawUsers.idError(id) ? null : await deps.users.get(id);
    const before = Anonymous.unusedBefore((deps.now ?? Date.now)(), deps.keepMs);
    if (account?.anonymous && (account.lastUsedAt ?? account.createdAt) < before && (await remove(deps, account))) return bad(res, REASONS.noAccount, 404);
  } catch (err) {
    console.error("Could not remove an old account", err); // never a reason to refuse to read it
  }
  next();
};

/** `POST /jigsaw-users/anonymous {language?}` makes the account of a visitor: the account, with its UID. */
export function anonymousRouter(deps: AnonymousDeps): express.Router {
  const now = deps.now ?? Date.now;
  const router = apiRouter();
  const brake = new Brake(now);
  router.post("/", async (req, res) => {
    // (a brake against a flood, not a lock)
    const address = addressOf(req);
    if (brake.over(`address ${address}`, PER_ADDRESS) || brake.over("all", PER_INSTANCE)) return bad(res, REASONS.manyVisitors, 429);
    try {
      for (const old of await deps.users.anonymousUnusedSince(Anonymous.unusedBefore(now(), deps.keepMs), SWEEP_MAX)) await remove(deps, old);
      await deps.sweep?.();
    } catch (err) {
      console.error("Could not remove old accounts", err); // never a reason to refuse a new one
    }
    const language = (req.body as { language?: unknown } | undefined)?.language;
    const made = await deps.users.createAnonymous({ language: JigsawLanguages.is(language) ? language : "", createdAt: now() });
    res.status(201).json(JigsawUsers.publicOf(made, made.id));
  });
  return router;
}
