import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { JigsawUsers, REASONS, SOCIAL_LINKS_MAX, SocialLinks } from "../src/models";
import { TEST_KEY_SECRET, memoryJigsaws, memoryUsers } from "./memory-plays";

// The links of an account to social media or a web site: public, and only for an account with a sign-in.

describe("a link of an account", () => {
  it("is kept as a https address, from what a person pastes", () => {
    expect(SocialLinks.address("  instagram.com/karin ")).toBe("https://instagram.com/karin");
    expect(SocialLinks.address("http://www.facebook.com/karin")).toBe("https://www.facebook.com/karin");
    expect(SocialLinks.address("https://example.no/puzzles?page=2")).toBe("https://example.no/puzzles?page=2");
  });

  it("is refused when it is no address of a web site", () => {
    for (const typed of ["", "karin", "@karin", "karin@gmail.com", "https://instagram.com@evil.example/", "javascript:alert(1)", "mailto:karin@example.com", "ftp://example.com", "https://localhost/", "https://127.0.0.1/", "two words.com", "example.com/" + "a".repeat(200), 5]) {
      expect(SocialLinks.address(typed), String(typed)).toBe("");
    }
  });

  it("is not one of Facebook's own-profile addresses, which lead every visitor to their own", () => {
    for (const typed of [SocialLinks.FACEBOOK_ME, "facebook.com/me/", "m.facebook.com/ME?ref=x", "fb.com/me", "facebook.com/profile.php"]) {
      expect(SocialLinks.address(typed), typed).toBe("");
      expect(SocialLinks.error([typed]), typed).toBe(REASONS.linkIsMe);
    }
    for (const typed of ["facebook.com/mette", "facebook.com/profile.php?id=42", "example.com/me"]) expect(SocialLinks.address(typed), typed).not.toBe("");
  });

  it("knows the service by the host, and nothing that only looks like it", () => {
    expect(SocialLinks.service("https://www.instagram.com/karin")).toEqual({ name: "Instagram", icon: "bi-instagram" });
    expect(SocialLinks.service("https://youtu.be/abc").name).toBe("YouTube");
    expect(SocialLinks.service("https://twitter.com/karin").name).toBe("X");
    expect(SocialLinks.service("https://www.example.no/")).toEqual({ name: "example.no", icon: "bi-globe" });
    expect(SocialLinks.service("https://notinstagram.com/").icon).toBe("bi-globe");
    expect(SocialLinks.service("https://instagram.com.example.org/").icon).toBe("bi-globe");
  });

  it("is once in a list of at most the most", () => {
    expect(SocialLinks.stored(["x.com/a", "https://x.com/a", "nonsense", 3])).toEqual(["https://x.com/a"]);
    const many = Array.from({ length: SOCIAL_LINKS_MAX + 1 }, (_, i) => `example.com/${i}`);
    expect(SocialLinks.stored(many)).toHaveLength(SOCIAL_LINKS_MAX);
    expect(JigsawUsers.change({ links: many })).toHaveProperty("error");
    expect(JigsawUsers.change({ links: ["nonsense"] })).toHaveProperty("error");
    expect(JigsawUsers.change({ links: "x.com/a" })).toHaveProperty("error");
    expect(JigsawUsers.change({ links: [] })).toEqual({ change: { links: [] } });
  });
});

describe("the links of an account", () => {
  const app = async () => {
    const users = memoryUsers("anna", "bo");
    await users.changeLogons("anna", () => ["login-anna"]);
    const verifier = { verify: async () => ({ uid: "login-anna" }) };
    const accounts = { sync: async () => Promise.reject(new Error("no account is synced here")) };
    return { made: createJigsawApp({ shareSecret: TEST_KEY_SECRET, jigsaw: memoryJigsaws(), users, logons: { verifier, accounts } }), users };
  };

  it("are saved and told to everybody, for an account with a sign-in", async () => {
    const { made } = await app();
    const saved = await request(made).put("/jigsaw/api/jigsaw-users/anna").set("X-Jigsaw-User", "anna").set("Authorization", "Bearer anna").send({ links: ["instagram.com/anna"] });
    expect(saved.status).toBe(200);
    expect(saved.body.links).toEqual(["https://instagram.com/anna"]);
    expect((await request(made).get("/jigsaw/api/jigsaw-users/anna")).body.links).toEqual(["https://instagram.com/anna"]);
  });

  it("are refused for an account without a sign-in, which is open to anybody", async () => {
    const { made } = await app();
    expect((await request(made).put("/jigsaw/api/jigsaw-users/bo").set("X-Jigsaw-User", "bo").send({ links: ["instagram.com/bo"] })).status).toBe(403);
    expect((await request(made).put("/jigsaw/api/jigsaw-users/bo").set("X-Jigsaw-User", "bo").send({ links: [] })).status).toBe(200);
  });

  it("are not told of an account that is open again", () => {
    const stored = { username: "bo", name: "Bo", links: ["https://x.com/bo"] };
    expect(JigsawUsers.publicOf(JigsawUsers.fromStored("bo", stored), "bo").links).toBeUndefined();
    expect(JigsawUsers.publicOf(JigsawUsers.fromStored("bo", { ...stored, firebaseUids: ["u"] })).links).toEqual(["https://x.com/bo"]);
  });
});
