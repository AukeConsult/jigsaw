import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { beforeAll, describe, expect, it } from "vitest";
import { firestoreTransactionStore } from "../src/payments/store";
import { firestoreUserStore } from "../src/jigsaw/jigsaw-users";
import { JIGSAW_TRANSACTIONS, JIGSAW_USERS, LICENSE_PRODUCT, Transactions } from "../src/models";

// The transactions on the real Firestore emulator (npm run test:emulator): the payment, the license and the account are written as one step.
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("the transactions on the Firestore emulator", () => {
  beforeAll(() => {
    if (!getApps().length) initializeApp({ projectId: "demo-canvas-test", storageBucket: "demo-canvas-test.appspot.com" });
  });

  const account = async (id: string) => (await getFirestore().collection(JIGSAW_USERS).doc(id).get()).data()!;
  const price = { currency: "NOK", amount: 10000 };

  it("gives and takes the license with the balance, once however often it is told", async () => {
    const users = firestoreUserStore();
    const made = (await users.create({ username: `payer-${Date.now()}`, name: "Payer", language: "en", createdAt: 1 }))!;
    const store = firestoreTransactionStore();
    const paymentId = `pi_${made.id}`;
    await store.add(Transactions.start(paymentId, made.id, LICENSE_PRODUCT, price, 1));
    await Promise.all([store.apply(paymentId, "paid", 2), store.apply(paymentId, "paid", 3)]);
    expect((await store.ofAccount(made.id)).map((t) => [t.type, t.amount]).sort()).toEqual([["license", -10000], ["payment", 10000]]);
    expect((await account(made.id)).balance).toEqual({ NOK: 0 });
    expect((await users.get(made.id))!.license?.paymentId).toBe(paymentId);

    await store.apply(paymentId, "refunded", 4);
    expect(await store.ofAccount(made.id)).toHaveLength(4);
    expect((await account(made.id)).balance).toEqual({ NOK: 0 });
    expect(await account(made.id)).not.toHaveProperty("license");

    // a deleted account: its transactions stay
    await users.remove(made.id);
    expect((await getFirestore().collection(JIGSAW_TRANSACTIONS).where("account", "==", made.id).get()).size).toBe(4);
  });
  it("gives two saves at once one turn of the day to make a picture public, and takes it back", async () => {
    const users = firestoreUserStore();
    const made = (await users.create({ username: `publisher-${Date.now()}`, name: "Holder", language: "en", createdAt: 1 }))!;
    const taken = await Promise.all([users.setPublishedAt(made.id, undefined, 5), users.setPublishedAt(made.id, undefined, 6)]);
    expect(taken.filter(Boolean)).toHaveLength(1);
    const at = (await users.get(made.id))!.publishedAt!;
    expect(await users.setPublishedAt(made.id, at, undefined)).toBe(true);
    expect(await account(made.id)).not.toHaveProperty("publishedAt");
  });
});
