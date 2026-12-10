import express from "express";
import { AiFailed, AiUnavailable } from "../common/openai-chat";
import { apiRouter, askerOf, bad } from "../common/http";
import { FeedItemData, JigsawLanguages, PostBodies, PostBody, TokenUsages } from "../models";
import type { BodyTranslator } from "./body-translator";
import type { PostBodyStore } from "./post-bodies";

// Making the bodies of a post in the other languages. It is done in two places by the same code (`translateBodies`): when the post is saved, within a time (what is not made then is left), and when a reader's page
// asks for a language that has none (`POST /jigsaw-feed/:id/body/translate`), one language, the one asked. The master body is the author's; an entry the AI makes carries the fingerprint of the master text it was
// made from, so a changed master text shows it as out of date (`PostBodies.outOfDate`), and **an entry the author wrote is never overwritten**. All AI is the service's (rule 15 of CLAUDE.md).

/** How a translation went: nothing to make, every language made, only some made, the AI could not be asked (no settings), or it failed. The post is saved in every case. */
export type BodyTranslation = "none" | "done" | "partial" | "unavailable" | "failed";

/** How long a save waits for the AI (milliseconds): the function has a minute in all, and the words of the tile are translated first. What is not made in time is made when a reader first asks for it. */
export const SAVE_BUDGET_MS = 35_000;
/** How long a reader's page waits for one language. */
export const READ_BUDGET_MS = 50_000;
/** how long a language that could not be made is left alone, so a page that is shown again and again does not ask the AI again and again */
const REST_MS = 10 * 60_000;

export interface BodyTranslateDeps {
  translator: BodyTranslator;
  bodies: PostBodyStore;
  /** keeps what a call used for the account that pays for it; a failure here never fails the translation */
  keepUsage?(userId: string, usage: ReturnType<typeof TokenUsages.record>): Promise<unknown>;
  now: () => number;
}

/**
 * Makes the body in each of `languages` from the master body, within `budgetMs`: every language at once, and one that is not done when the time is out is stopped and left. What was made is kept, unless the master
 * text was changed meanwhile (what was made of the old text is not kept). What each call used is kept for `payer`, also when it failed or came too late to be used.
 */
export async function translateBodies(
  deps: BodyTranslateDeps,
  post: { id: string; payer?: string },
  master: PostBody,
  languages: readonly string[],
  budgetMs: number,
): Promise<{ result: BodyTranslation; made: PostBody[] }> {
  if (!languages.length) return { result: "none", made: [] };
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), budgetMs);
  const answers = await Promise.all(
    languages.map(async (language) => {
      try {
        return { language, ...(await deps.translator.translate(master.markdown, master.language, language, stop.signal)) };
      } catch (error) {
        return { language, error };
      }
    }),
  ).finally(() => clearTimeout(timer));

  const sourceHash = PostBodies.hashOf(master.markdown);
  const now = PostBodies.entryOf(await deps.bodies.list(post.id), master.language);
  const holds = !!now && PostBodies.hashOf(now.markdown) === sourceHash; // the master text may have been changed while the AI worked
  const made: PostBody[] = [];
  for (const answer of answers) {
    if (!("markdown" in answer) || !holds) continue;
    const body: PostBody = { language: answer.language, markdown: answer.markdown, by: "ai", sourceHash };
    await deps.bodies.put(post.id, body);
    made.push(body);
  }

  if (post.payer && deps.keepUsage) {
    for (const answer of answers) {
      const usage = "markdown" in answer ? answer.usage : answer.error instanceof AiFailed ? answer.error.usage : undefined;
      if (!usage) continue;
      const ok = "markdown" in answer;
      await deps.keepUsage(post.payer, TokenUsages.record(usage, { userId: post.payer, kind: "translate", feedId: post.id, status: ok ? "ok" : "failed", applied: ok && holds, now: deps.now() })).catch(() => undefined);
    }
  }

  if (made.length === languages.length) return { result: "done", made };
  if (made.length) return { result: "partial", made };
  return { result: answers.some((a) => "error" in a && a.error instanceof AiUnavailable) ? "unavailable" : "failed", made };
}

/** What the route needs from the app. */
export interface BodyTranslateRouterDeps extends BodyTranslateDeps {
  /** the tile, when this account (nobody: a visitor) may look at it; null when there is no such tile or it is not shown to them */
  find(id: string, me: string | undefined): Promise<{ data: FeedItemData } | null>;
}

/**
 * `POST /jigsaw-feed/:id/body/translate` with `{ language }`: **the body of the post in that language**, made from its master body when it has none or the one it has was made from other words, and kept; the answer
 * is the body. Anybody who may look at the post may ask, the AI is asked once for the words as they are, and **the post's owner pays** (who asks, for a post with no owner).
 */
export function bodyTranslateRouter(deps: BodyTranslateRouterDeps, budgetMs: number = READ_BUDGET_MS): express.Router {
  const router = apiRouter();
  /** the languages being made now, by post, language and words, so that several readers at once ask the AI once */
  const running = new Map<string, Promise<PostBody | null>>();
  const resting = new Map<string, number>();

  router.post("/:id/body/translate", async (req, res) => {
    const id = String(req.params.id);
    const me = askerOf(req);
    const language = (req.body as { language?: unknown } | undefined)?.language;
    if (!JigsawLanguages.is(language)) return bad(res, JigsawLanguages.error(language) || "Say which language.", 400);
    const found = await deps.find(id, me);
    if (!found?.data.hasBody) return bad(res, "No such post.", 404);

    const bodies = await deps.bodies.list(id);
    const master = PostBodies.entryOf(bodies, found.data.masterLanguage);
    if (!master) return bad(res, "No such post.", 404);
    if (!PostBodies.outOfDate(bodies, master.language, [language]).length) return void res.json({ body: PostBodies.entryOf(bodies, language) ?? master }); // there already: its own, or the master language

    const key = JSON.stringify([id, language, PostBodies.hashOf(master.markdown)]);
    if ((resting.get(key) ?? 0) > deps.now()) return bad(res, "It could not be translated. Try again later.", 503);
    let job = running.get(key);
    if (!job) {
      job = translateBodies(deps, { id, payer: found.data.ownerUid ?? me }, master, [language], budgetMs)
        .then(({ result, made }) => {
          if (!made.length) resting.set(key, deps.now() + REST_MS);
          return result === "unavailable" ? Promise.reject(new AiUnavailable("The translation is not available now.")) : (made[0] ?? null);
        })
        .finally(() => running.delete(key));
      running.set(key, job);
    }
    try {
      const body = await job;
      if (!body) return bad(res, "The translation failed.", 502);
      res.json({ body });
    } catch (err) {
      bad(res, err instanceof AiUnavailable ? err.message : "The translation failed.", err instanceof AiUnavailable ? 503 : 502);
    }
  });

  return router;
}
