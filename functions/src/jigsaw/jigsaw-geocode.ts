import express from "express";
import { Locations } from "../models";
import { FoundPlace, SEARCH_WORDS_MAX } from "../models/shared/geocode";
import { addressOf, Brake } from "../common/brake";
import { apiRouter, bad } from "../common/http";
import { Geocoder, GeocoderBusy } from "./geocoder";
import { LocaleData } from "./locale-data";

/** how many searches and tapped spots one address gets in an hour */
export const GEOCODE_PER_ADDRESS = 200;

/**
 * `POST /jigsaw-geocode {text}` lists what a typed text can be, and `POST /jigsaw-geocode/at {point}` says what is at a tapped spot (`{}` at sea), both from OpenStreetMap through `geocoder.ts`. For anybody:
 * the filter is used without an account, and a visitor's account is made only as they save. Only countries the app knows are answered.
 */
export function jigsawGeocodeRouter(geocoder: Geocoder, now: () => number = Date.now): express.Router {
  const router = apiRouter();
  const brake = new Brake(now);
  const known = (found: FoundPlace | null): found is FoundPlace => !!found && LocaleData.hasCountry(found.location!);
  const answer = async (req: express.Request, res: express.Response, ask: () => Promise<unknown>) => {
    if (brake.over(addressOf(req), GEOCODE_PER_ADDRESS)) return bad(res, "Too many searches just now: try again later.", 429);
    try {
      res.json(await ask());
    } catch (err) {
      if (err instanceof GeocoderBusy) return bad(res, err.message, 429);
      console.error("Could not search for a place", err);
      bad(res, "The place could not be looked up.", 502);
    }
  };
  router.post("/", (req, res) => {
    const text = (req.body as { text?: unknown } | undefined)?.text;
    const words = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
    if (!words || words.length > SEARCH_WORDS_MAX) return bad(res, `The text is from 1 to ${SEARCH_WORDS_MAX} characters.`);
    return answer(req, res, async () => (await geocoder.search(words)).filter(known));
  });
  router.post("/at", (req, res) => {
    const point = (req.body as { point?: unknown } | undefined)?.point as { lat?: unknown; lon?: unknown } | undefined;
    if (!Locations.rounded(point)) return bad(res, "A point is a latitude and a longitude.");
    return answer(req, res, async () => {
      const found = await geocoder.at({ lat: point!.lat as number, lon: point!.lon as number });
      return known(found) ? found : {};
    });
  });
  return router;
}
