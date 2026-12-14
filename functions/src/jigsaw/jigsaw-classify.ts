import express from "express";
import { AiUsage, Classifications, JigsawInput, JigsawLanguages, JigsawSettings, JigsawSpec, Located, TokenUsages } from "../models";
import { LocaleData } from "./locale-data";
import { AiFailed, AiUnavailable } from "../common/openai-chat";
import { Classifier } from "./classifier";
import { Picture } from "./jigsaw-image";
import { apiRouter, askerOf, bad } from "../common/http";
import { REASONS } from "../models/shared/reasons";

/** What the route needs from the app. */
export interface ClassifyDeps {
  classifier: Classifier;
  jigsawById(id: string): Promise<JigsawSpec | null>;
  /** the stored picture of the jigsaw, null when it has none */
  pictureOf(id: string): Promise<Picture | null>;
  /** replaces the settings of the jigsaw (the store's update) */
  update(id: string, input: JigsawInput): Promise<JigsawSpec | null>;
  /** keeps what a call used for the user who pays for it (the token use, to be paid for later); a failure here never fails the classification */
  keepUsage?(userId: string, usage: ReturnType<typeof TokenUsages.record>): Promise<unknown>;
  now?: () => number;
  /** the places that are used already (`NO/Lofoten`), told to the AI so a place is written one way */
  places?(): Promise<string[]>;
}

/** Where the AI said, when it is a country that exists (or a continent); else nothing of it. */
export const knownPlace = ({ location, place, spot, point }: Located): Located =>
  location && (LocaleData.hasCountry(location) || LocaleData.withCountries([location]).length > 1) ? { location, ...(place ? { place } : {}), ...(spot ? { spot } : {}), ...(point ? { point } : {}) } : {};

/**
 * The classification of one jigsaw by its picture, `POST /jigsaw/:id/classify` (mounted at `/jigsaw/:id/classify`): the AI says the categories, the motive difficulty and the name the picture
 * suggests (in the base language of the picture; never a description), and the answer is given back. With `?apply=true` they are also put on the jigsaw: the categories (when it said some), the motive difficulty and the name;
 * nothing else of the jigsaw changes. Only its owner may (a jigsaw from before owners is any account's; the header `X-Jigsaw-User` is the UID of who asks).
 */
export function jigsawClassifyRouter(deps: ClassifyDeps): express.Router {
  const router = apiRouter({ mergeParams: true });

  router.post("/", async (req, res) => {
    const id = (req.params as { id: string }).id;
    const jigsaw = await deps.jigsawById(id);
    if (!jigsaw) return bad(res, REASONS.noJigsaw, 404);
    if (jigsaw.ownerUid && askerOf(req) !== jigsaw.ownerUid) return bad(res, "Only the owner of a jigsaw can classify it.", 403);
    const language = JigsawLanguages.of(jigsaw); // the name is written in the base language of the picture
    const picture = await deps.pictureOf(id);
    if (!picture) return bad(res, "This jigsaw has no picture to look at.", 409);

    // the user who pays is the one who asks (the owner; a jigsaw from before owners has the header's user, or nobody when an admin's login names none)
    const payer = askerOf(req) || jigsaw.ownerUid;
    const keep = async (usage: AiUsage | undefined, status: "ok" | "failed", applied: boolean) => {
      if (!usage || !payer || !deps.keepUsage) return;
      await deps.keepUsage(payer, TokenUsages.record(usage, { userId: payer, kind: "classify", jigsawId: id, status, applied, now: (deps.now ?? Date.now)() })).catch(() => undefined);
    };

    let found;
    try {
      const places = (await deps.places?.().catch(() => [])) ?? [];
      found = await deps.classifier.classify({ data: picture.data, mime: picture.mime }, language, { name: jigsaw.name, description: jigsaw.description, point: jigsaw.point, places });
    } catch (err) {
      if (err instanceof AiUnavailable) return bad(res, err.message, 503);
      if (err instanceof AiFailed) await keep(err.usage, "failed", false);
      return bad(res, `The classification failed: ${err instanceof Error ? err.message : "unknown error"}`, 502);
    }

    const { usage, location, place, spot, point, ...said } = found; // what it used is kept for the user, not given to the page
    const answer = { ...said, ...knownPlace({ location, place, spot, point }) };
    const apply = req.query.apply === "true";
    if (!apply) {
      await keep(usage, "ok", false);
      return void res.json({ ...answer, applied: false });
    }
    // the jigsaw as it is now: it may have been changed while the AI worked, and only what the AI says is put on it
    const current = await deps.jigsawById(id);
    if (!current) {
      await keep(usage, "ok", false);
      return bad(res, REASONS.noJigsaw, 404);
    }
    const settings = new JigsawSettings({
      ...current,
      ...Classifications.fillLocation(current, answer), // (only what is empty: a location the person chose stays)
      ...(answer.categories.length ? { categories: answer.categories } : {}),
      ...(answer.motive ? { motive: answer.motive } : {}),
      ...(answer.name ? { name: answer.name } : {}),
    });
    const error = settings.error();
    if (error) {
      await keep(usage, "ok", false);
      return bad(res, `The classification could not be applied: ${error}`, 500);
    }
    await deps.update(id, settings.stored());
    await keep(usage, "ok", true);
    res.json({ ...answer, applied: true });
  });

  return router;
}
