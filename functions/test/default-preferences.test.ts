import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, JigsawUsers } from "../src/models";

// What somebody has who has chosen nothing is in one object, under the names of the fields of the account.

describe("the default preferences", () => {
  it("is a choice an account can keep as it is, so it can later come from the database", () => {
    expect(JigsawUsers.change(DEFAULT_PREFERENCES)).toEqual({ change: DEFAULT_PREFERENCES });
    expect(JigsawUsers.fromStored("a", JSON.parse(JSON.stringify(DEFAULT_PREFERENCES)))).toMatchObject(DEFAULT_PREFERENCES);
  });
});
