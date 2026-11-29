import express from "express";
import { Anonymous, JigsawLanguages, JigsawUserSpec, JigsawUsers } from "../models";
import type { UserStore } from "./jigsaw-users";
import { apiRouter, bad } from "../common/http";

// Making the account of a visitor who has not given a name (`models/shared/anonymous.ts`): an account that is not verified like any other, with an empty name and alias. The ones that are not used for long are removed,
// with all they have: a few each time a new one is made, and one that is asked for after its time.

/** The most accounts removed when a new one is made: the old ones go a few at a time, so no function of its own is needed. */
const SWEEP_MAX = 3;
/** The most accounts one address can make in an hour, and all addresses together, on one instance of the function (so it is a brake, not an exact limit). */
const PER_ADDRESS = 20;
const PER_INSTANCE = 500;
const HOUR = 60 * 60 * 1000;

/** Counts what is asked of it within an hour, by key. */
class Brake {
  private readonly counted = new Map<string, number>();
  private since = 0;

  constructor(private readonly now: () => number) {}

  /** Whether this is more than `max` of the key in the hour. */
  over(key: string, max: number): boolean {
    if (this.now() - this.since >= HOUR) {
      this.counted.clear();
      this.since = this.now();
    }
    const count = (this.counted.get(key) ?? 0) + 1;
    this.counted.set(key, count);
    return count > max;
  }
}

export interface AnonymousDeps {
  users: UserStore;
  /** takes away everything an account has: its pictures and rounds (before the account itself goes) */
  purge: (userId: string) => Promise<void>;
  /** what else is removed now and then, when an account is made (the guests of an earlier version) */
  sweep?: () => Promise<void>;
  now?: () => number;
  /** how long an unused account is kept (milliseconds) */
  keepMs: number;
  /** ONLY FOR A TEST on this computer: the accounts made from this time on expire like the ones without a name, also with a name; the ones made before are never touched */
  testSince?: number;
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
    const timed = !!account && (account.anonymous || (deps.testSince !== undefined && account.createdAt >= deps.testSince));
    if (account && timed && (account.lastUsedAt ?? account.createdAt) < before && (await remove(deps, account))) return bad(res, "No such account.", 404);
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
    // the address as Hosting says it (anybody calling the function itself can write what they like: this is a brake against a flood, not a lock)
    const address = req.get("fastly-client-ip") || req.get("x-forwarded-for")?.split(",")[0].trim() || req.ip || "";
    if (brake.over(`address ${address}`, PER_ADDRESS) || brake.over("all", PER_INSTANCE)) return bad(res, "Too many new visitors just now: try again later.", 429);
    try {
      for (const old of await deps.users.anonymousUnusedSince(Anonymous.unusedBefore(now(), deps.keepMs), SWEEP_MAX)) await remove(deps, old);
      await deps.sweep?.();
    } catch (err) {
      console.error("Could not remove old accounts", err); // never a reason to refuse a new one
    }
    const language = (req.body as { language?: unknown } | undefined)?.language;
    const made = await deps.users.createAnonymous({ language: JigsawLanguages.is(language) ? language : "", createdAt: now() });
    res.status(201).json(JigsawUsers.ownerView(made));
  });
  return router;
}
