import { getFirestore } from "firebase-admin/firestore";
import { GeoPoint } from "../models";
import { FoundPlace, Geocoded, NominatimEntry, PLACES_FOUND_MAX } from "../models/shared/geocode";
import { TtlCache } from "../common/ttl-cache";

// **The search of OpenStreetMap** (Nominatim), the one place that calls it. Its rules (https://operations.osmfoundation.org/policies/nominatim/) are kept here: at most one call a second for the whole app, the app
// says who it is, answers are kept, and nothing is asked while somebody types. It can be changed for another server with `GEOCODER_URL`. `Geocoder` is the port: a fake is what the tests use.

export interface Geocoder {
  /** what a typed text can be, the best first */
  search(text: string): Promise<FoundPlace[]>;
  /** what is at a spot (null at sea) */
  at(point: GeoPoint): Promise<FoundPlace | null>;
}

/** Too many are waiting for their turn: nothing was asked. */
export class GeocoderBusy extends Error {}

export const GEOCODER_URL = "https://nominatim.openstreetmap.org";
/** how the app says who it is to the server it asks */
export const GEOCODER_AGENT = "KarinsJigsaw/1.0 (+https://karins-jigsaw.web.app/)";

/** the time between two calls, and the longest a call waits for its turn */
export const TURN_GAP_MS = 1100;
export const TURN_MAX_WAIT_MS = 5000;

/** How long to wait for the next turn and when the one after it is, when the next free moment is `free`; null when the wait would be too long. */
export function nextTurn(free: number, now: number): { wait: number; free: number } | null {
  const turn = Math.max(now, free);
  return turn - now > TURN_MAX_WAIT_MS ? null : { wait: turn - now, free: turn + TURN_GAP_MS };
}

/** Takes the next turn: how long to wait for it, or null when there are too many. */
export type Turns = () => Promise<number | null>;

/** The turns of all the instances of the function, kept in one document. */
export function firestoreTurns(now: () => number = Date.now): Turns {
  return () => {
    const ref = getFirestore().collection("jigsaw-config").doc("geocoder");
    return getFirestore().runTransaction(async (tx) => {
      const turn = nextTurn(Number((await tx.get(ref)).data()?.free) || 0, now());
      if (turn) tx.set(ref, { free: turn.free });
      return turn?.wait ?? null;
    });
  };
}

export interface NominatimDeps {
  turns: Turns;
  url?: string;
  agent?: string;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<unknown>;
  now?: () => number;
}

export function nominatimGeocoder(deps: NominatimDeps): Geocoder {
  const fetchFn = deps.fetchFn ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const url = (deps.url || GEOCODER_URL).replace(/\/+$/, "");
  const DAY = 24 * 60 * 60 * 1000;
  const found = new TtlCache<FoundPlace[]>(DAY, 500, deps.now);

  /** One call, in its turn. Without a language the names are the local ones. */
  const call = async (path: string, query: Record<string, string>): Promise<NominatimEntry[]> => {
    const wait = await deps.turns();
    if (wait === null) throw new GeocoderBusy("Too many are searching just now: try again in a moment.");
    if (wait > 0) await sleep(wait);
    const params = new URLSearchParams({ ...query, format: "jsonv2", addressdetails: "1" });
    const res = await fetchFn(`${url}/${path}?${params}`, { headers: { "User-Agent": deps.agent || GEOCODER_AGENT }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`The search of places answered ${res.status}.`);
    const body = (await res.json()) as NominatimEntry[] | (NominatimEntry & { error?: unknown });
    return Array.isArray(body) ? body : body.error ? [] : [body];
  };

  /** The entries, with names in other letters asked for once more in English. */
  const latin = async (path: string, query: Record<string, string>): Promise<NominatimEntry[]> => {
    const local = await call(path, query);
    if (!Geocoded.needsLatin(local.map((entry) => Geocoded.read(entry)))) return local;
    const other = new Map((await call(path, { ...query, "accept-language": "en" })).map((entry) => [Geocoded.id(entry), entry]));
    return local.map((entry) => Geocoded.inLatin(entry, other.get(Geocoded.id(entry))));
  };

  return {
    search: (text) => found.get(`search ${text.toLowerCase()}`, async () => Geocoded.list(await latin("search", { q: text, limit: String(PLACES_FOUND_MAX * 2) }))),
    at: async ({ lat, lon }) => {
      const spot = { lat: lat.toFixed(4), lon: lon.toFixed(4) }; // about 10 m: enough to tell the street
      const [one] = await found.get(`at ${spot.lat},${spot.lon}`, async () => {
        const read = Geocoded.read((await latin("reverse", { ...spot, zoom: "17" }))[0]);
        return read ? [read] : [];
      });
      return one ?? null;
    },
  };
}

/** The geocoder of the deployed app and of the emulator. */
export const configuredGeocoder = (env: Record<string, string | undefined> = process.env): Geocoder => nominatimGeocoder({ turns: firestoreTurns(), url: env.GEOCODER_URL, agent: env.GEOCODER_AGENT });
