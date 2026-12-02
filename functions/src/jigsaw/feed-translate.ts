import express from "express";
import { AiUsage, FeedItemData, FeedItems, FeedTexts, FieldWrite, TokenUsages } from "../models";
import { AiFailed, AiUnavailable } from "../common/openai-chat";
import { apiRouter, askerOf, bad } from "../common/http";
import { Translator } from "./translator";

// Translating the words of a tile of the home page (an information, an offer or a package) **when it is shown** to a reader whose language it lacks: the words are made when the tile is saved, but a language that
// came later (or a failed translation) leaves a tile that shows in its master language. As for a picture (`jigsaw-translate.ts`), the page only names the tile: the words are read here, from what is saved, so
// nobody can have a text of their own translated, and all AI is the service's (rule 15 of CLAUDE.md).

/** how long words that could not be translated are left alone, so that a page that is shown again and again does not ask the AI again and again */
const REST_MS = 10 * 60_000;

/** What the route needs from the app. */
export interface FeedTranslateDeps {
  translator: Translator;
  /** the tile, when this account (nobody: a visitor) may look at it, and where to write its words; null when there is no such tile or it is not shown to them */
  find(id: string, me: string | undefined): Promise<{ data: FeedItemData; write(write: FieldWrite): Promise<boolean> } | null>;
  /** keeps what a call used for the account that pays for it; a failure here never fails the translation */
  keepUsage?(userId: string, usage: ReturnType<typeof TokenUsages.record>): Promise<unknown>;
  now?: () => number;
}

/**
 * `POST /jigsaw-feed/:id/translate`: **the words of the tile in every language it lacks**, made from its master words and kept with it; the answer is all its words (`texts`). Anybody who may look at the tile may
 * ask, and the AI is asked only for what is missing, so once for the words as they are; **the tile's owner pays** (who asks, for a tile with no owner).
 */
export function feedTranslateRouter(deps: FeedTranslateDeps): express.Router {
  const router = apiRouter();
  const now = deps.now ?? Date.now;
  /** the translations being made now, by tile and words, so that several readers at once ask the AI once */
  const running = new Map<string, Promise<FeedItemData["texts"]>>();
  const resting = new Map<string, number>();

  const translate = async (id: string, me: string | undefined, data: FeedItemData, to: readonly string[]): Promise<FeedItemData["texts"]> => {
    const master = FeedTexts.entryOf(data.texts, data.masterLanguage)!;
    const payer = data.ownerUid ?? me;
    const spent = async (usage: AiUsage | undefined, status: "ok" | "failed", applied: boolean) => {
      if (!usage || !payer || !deps.keepUsage) return;
      await deps.keepUsage(payer, TokenUsages.record(usage, { userId: payer, kind: "translate", feedId: id, status, applied, now: now() })).catch(() => undefined);
    };
    let answer;
    try {
      answer = await deps.translator.translate({ title: master.title, text: master.text, label: master.label }, data.masterLanguage, to);
    } catch (err) {
      if (err instanceof AiFailed) await spent(err.usage, "failed", false);
      throw err;
    }
    // the words may have been changed while the AI worked: what was made of the old ones is not kept
    const after = await deps.find(id, me);
    const afterMaster = after ? FeedTexts.entryOf(after.data.texts, after.data.masterLanguage) : undefined;
    const holds = !!after && !!afterMaster && FeedTexts.hashOf(afterMaster) === FeedTexts.hashOf(master);
    const made = holds ? FeedItems.withTranslations(after.data, answer.made) : null;
    if (holds && made) await after.write({ set: { texts: made.texts, sourceHash: made.sourceHash }, remove: [] });
    await spent(answer.usage, "ok", holds);
    return made?.texts ?? after?.data.texts ?? data.texts;
  };

  router.post("/:id/translate", async (req, res) => {
    const id = String(req.params.id);
    const me = askerOf(req);
    const found = await deps.find(id, me);
    if (!found) return bad(res, "No such tile.", 404);
    const to = FeedItems.toTranslate(found.data);
    if (!to.length) return void res.json({ texts: found.data.texts });

    const master = FeedTexts.entryOf(found.data.texts, found.data.masterLanguage)!;
    const words = JSON.stringify([id, FeedTexts.hashOf(master)]);
    if ((resting.get(words) ?? 0) > now()) return bad(res, "It could not be translated. Try again later.", 503);
    let job = running.get(words);
    if (!job) {
      job = translate(id, me, found.data, to).finally(() => running.delete(words));
      running.set(words, job);
    }
    try {
      res.json({ texts: await job });
    } catch (err) {
      resting.set(words, now() + REST_MS);
      if (err instanceof AiUnavailable) return bad(res, err.message, 503);
      bad(res, "The translation failed.", 502);
    }
  });

  return router;
}
