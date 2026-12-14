import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { apiRouter, bad } from "../common/http";

/** The map of the countries, made by `scripts/make-world-map.mjs`; it is part of what is deployed (`functions/assets/`). The path is the same from the source and from the compiled file. */
const FILE = resolve(__dirname, "../../assets/world-map.json");
/** how long a browser keeps the map: it changes only with a deploy */
const KEEP_SECONDS = 24 * 60 * 60;

/** `GET /jigsaw-map`: the outlines of the countries with their codes (`WorldMapData`), which the app reads only when it needs them, so they are no part of what it is made of. Open to anybody. */
export function worldMapRouter() {
  const router = apiRouter();
  let kept: string | undefined;
  router.get("/", (_req, res) => {
    try {
      kept ??= readFileSync(FILE, "utf8");
    } catch {
      return void bad(res, "There is no map.", 404);
    }
    res.set("Cache-Control", `public, max-age=${KEEP_SECONDS}`);
    res.type("application/json").send(kept);
  });
  return router;
}
