import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { LocaleData } from "../src/jigsaw/locale-data";
import { CURRENCIES, Countries, JigsawLanguages, JigsawUsers } from "../src/models";
import type { LocaleAnswer } from "../src/models";
import { PUBLISHER, TEST_KEY_SECRET, memoryUsers } from "./memory-plays";

// The country of an account gives the app its language and the packages their currency when none is chosen; the service owns the table and the app reads it (`GET /jigsaw/api/locale`).

describe("the countries the service knows", () => {
  const table = LocaleData.countries();
  const offer = (code: string) => table.find((c) => c.code === code);

  it("are codes of two capital letters, each once, and only real ones are known", () => {
    expect(table.every((c) => Countries.is(c.code))).toBe(true);
    expect(new Set(table.map((c) => c.code)).size).toBe(table.length);
    expect([LocaleData.hasCountry("NO"), LocaleData.hasCountry("ZZ"), LocaleData.hasCountry("no"), LocaleData.hasCountry(undefined)]).toEqual([true, false, false, false]);
  });

  it("speak only languages the app has, and are priced only in a currency the app offers", () => {
    for (const country of table) {
      expect(country.languages.every((l) => JigsawLanguages.is(l))).toBe(true);
      expect((CURRENCIES as readonly string[]).includes(country.currency)).toBe(true);
    }
  });

  it("give a language and a currency: the first language it speaks, the euro unless it has one of its own among the currencies", () => {
    expect(offer("CH")).toEqual({ code: "CH", languages: ["de", "fr", "it"], currency: "EUR", continent: "150" });
    expect([offer("NO")?.languages, offer("NO")?.currency]).toEqual([["nb"], "NOK"]);
    expect([offer("SE")?.currency, offer("DK")?.currency, offer("GB")?.currency, offer("US")?.currency]).toEqual(["SEK", "DKK", "GBP", "USD"]);
    expect(offer("US")?.languages).toEqual([]); // speaks only English
    expect(offer("JP")?.currency).toBe("EUR"); // its own currency is not offered
  });

  it("are read by the rules of the model", () => {
    expect([Countries.languageOf(table, "NO"), Countries.languageOf(table, "BE"), Countries.languageOf(table, "US"), Countries.languageOf(table, "ZZ"), Countries.languageOf(table, undefined)]).toEqual(["nb", "nl", "en", null, null]);
    expect([Countries.currencyOf(table, "NO"), Countries.currencyOf(table, "ZZ"), Countries.currencyOf(table, undefined)]).toEqual(["NOK", "EUR", "EUR"]);
    expect([Countries.error(undefined), Countries.error(""), Countries.error("NO")]).toEqual(["", "", ""]);
    expect(Countries.error("Norway")).toMatch(/two capital letters/);
  });
});

describe("GET /jigsaw-locale", () => {
  it("tells the countries, to anybody (the languages are the model's, not asked for)", async () => {
    const res = await request(createJigsawApp({ shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, users: memoryUsers() })).get("/jigsaw/api/jigsaw-locale");
    const answer = res.body as LocaleAnswer;
    expect(res.status).toBe(200);
    expect(Object.keys(answer)).toEqual(["countries"]);
    expect(answer.countries).toEqual(LocaleData.countries());
    expect(res.get("Cache-Control")).toMatch(/max-age/);
  });
});

describe("the country of an account", () => {
  const app = () => createJigsawApp({ shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, users: memoryUsers("anna", "bo") });

  it("is chosen in the edit form, taken away with an empty one, and only a country the service knows", async () => {
    const a = app();
    const id = (await request(a).get("/jigsaw/api/jigsaw-users")).body[0].id as string;
    const put = (body: object) => request(a).put(`/jigsaw/api/jigsaw-users/${id}`).set("X-Jigsaw-User", id).send(body);
    expect(((await put({ country: "NO" })).body as { country: string }).country).toBe("NO");
    expect((await put({ country: "Norway" })).status).toBe(400);
    const unknown = await put({ country: "ZZ" });
    expect([unknown.status, unknown.body.error]).toEqual([400, "Choose a country from the list."]);
    expect(((await put({ country: "NO" })).body as { country: string }).country).toBe("NO"); // a refused change left it as it was
    expect((await put({ country: "" })).body.country).toBeUndefined();
  });

  it("is private: told to the account itself and to nobody else, not in a list or by its user name", async () => {
    const a = app();
    const list = (await request(a).get("/jigsaw/api/jigsaw-users")).body as { id: string; username: string }[];
    const [anna, bo] = list;
    await request(a).put(`/jigsaw/api/jigsaw-users/${anna.id}`).set("X-Jigsaw-User", anna.id).send({ country: "SE" });
    const read = (as: string | undefined) => {
      const r = request(a).get(`/jigsaw/api/jigsaw-users/${anna.id}`);
      return (as ? r.set("X-Jigsaw-User", as) : r).then((res) => res.body.country as string | undefined);
    };
    expect(await read(anna.id)).toBe("SE");
    expect(await read(bo.id)).toBeUndefined();
    expect(await read(undefined)).toBeUndefined();
    expect(((await request(a).get("/jigsaw/api/jigsaw-users")).body as { country?: string }[]).some((u) => u.country)).toBe(false);
    expect((await request(a).get(`/jigsaw/api/jigsaw-users/by-username/${anna.username}`)).body.country).toBeUndefined();
  });

  it("is read from the database only when it has the form of a country, and kept by the model's own rules", () => {
    expect(JigsawUsers.fromStored("u", { username: "u1x", name: "U", country: "NO" } as never).country).toBe("NO");
    expect(JigsawUsers.fromStored("u", { username: "u1x", name: "U", country: "norway" } as never).country).toBeUndefined();
    expect(JigsawUsers.fromStored("u", { username: "u1x", name: "U", country: "" } as never).country).toBeUndefined();
    expect(JigsawUsers.change({ country: "NO" })).toEqual({ change: { country: "NO" } });
    expect(JigsawUsers.change({ country: 5 })).toHaveProperty("error");
  });
});
