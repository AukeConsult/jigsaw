import { LocaleAnswer } from "../models";
import { apiRouter } from "../common/http";
import { LocaleData } from "./locale-data";

/** How long a browser keeps the answer: it changes only when the service is deployed with another country. */
const KEEP_SECONDS = 300;

/**
 * `GET /jigsaw-locale`: the countries (`LocaleAnswer`), so the app keeps no list of them: the country of an account and the currency of a package read it. (The languages are not asked for: they are `JIGSAW_LANGUAGES`, in the model both sides have.) Open to anybody, like the rest of what is shown before anybody has logged on.
 */
export function localeRouter() {
  const router = apiRouter();
  const answer: LocaleAnswer = { countries: LocaleData.countries() };
  router.get("/", (_req, res) => {
    res.set("Cache-Control", `public, max-age=${KEEP_SECONDS}`);
    res.json(answer);
  });
  return router;
}
