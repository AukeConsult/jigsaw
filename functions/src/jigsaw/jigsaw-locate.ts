import express from "express";
import { AiUsage, PLACE_MAX, TokenUsages } from "../models";
import { AiFailed, AiUnavailable } from "../common/openai-chat";
import { apiRouter, askerOf, bad } from "../common/http";
import { Locator } from "./classifier";
import { knownPlace } from "./jigsaw-classify";

export interface LocateDeps {
  locator: Locator;
  /** the places that are used already (`NO/Lofoten`) */
  places(): Promise<string[]>;
  keepUsage?(userId: string, usage: ReturnType<typeof TokenUsages.record>): Promise<unknown>;
  now?: () => number;
}

/**
 * `POST /jigsaw-locate {text}`: where a typed place is, asked of the AI: `{location?, place?, point?}` (nothing when the text names no place on earth). Only for an account (the app puts `accountOnly` before
 * it): the call costs, and what it used is kept for the account as the classification's is.
 */
export function jigsawLocateRouter(deps: LocateDeps): express.Router {
  const router = apiRouter();
  router.post("/", async (req, res) => {
    const text = (req.body as { text?: unknown } | undefined)?.text;
    if (typeof text !== "string" || !text.trim() || text.trim().length > PLACE_MAX) return bad(res, `The text is from 1 to ${PLACE_MAX} characters.`);
    const payer = askerOf(req);
    const keep = async (usage: AiUsage | undefined, status: "ok" | "failed") => {
      if (!usage || !payer || !deps.keepUsage) return;
      await deps.keepUsage(payer, TokenUsages.record(usage, { userId: payer, kind: "locate", status, applied: false, now: (deps.now ?? Date.now)() })).catch(() => undefined);
    };
    try {
      const { usage, ...found } = await deps.locator.locate(text.trim(), await deps.places().catch(() => []));
      await keep(usage, "ok");
      res.json(knownPlace(found));
    } catch (err) {
      if (err instanceof AiUnavailable) return bad(res, err.message, 503);
      if (err instanceof AiFailed) await keep(err.usage, "failed");
      bad(res, `The place could not be found: ${err instanceof Error ? err.message : "unknown error"}`, 502);
    }
  });
  return router;
}
