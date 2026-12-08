import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { AccountTransaction, JIGSAW_TRANSACTIONS, JIGSAW_USERS, Licenses, PaymentEvent, Transactions } from "../models";

/** Where the transactions are kept (Firestore in the app, memory in the tests): `jigsaw-transactions`, one document each. */
export interface TransactionStore {
  get(id: string): Promise<AccountTransaction | null>;
  add(transaction: AccountTransaction): Promise<void>;
  ofAccount(account: string): Promise<AccountTransaction[]>;
  /**
   * Something has happened to a payment (`Transactions.after`): its transactions are written, and the account gets the balance and the license they give it, **all as one step**. Nothing is written
   * for a payment that is not there, or when it changes nothing. An account that is deleted gets nothing; the transactions of its payment are kept.
   */
  apply(paymentId: string, event: PaymentEvent, now: number): Promise<void>;
}

export function firestoreTransactionStore(): TransactionStore {
  const db = () => getFirestore();
  const transactions = () => db().collection(JIGSAW_TRANSACTIONS);
  const of = (account: string) => transactions().where("account", "==", account); // one equality: no index needed
  const read = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => docs.map((d) => Transactions.stored(d.id, d.data())).filter((t): t is AccountTransaction => !!t);
  return {
    async get(id) {
      return Transactions.stored(id, (await transactions().doc(id).get()).data());
    },
    async add({ id, ...transaction }) {
      await transactions().doc(id).set(transaction);
    },
    async ofAccount(account) {
      return read((await of(account).get()).docs);
    },
    async apply(paymentId, event, now) {
      await db().runTransaction(async (tx) => {
        const payment = Transactions.stored(paymentId, (await tx.get(transactions().doc(paymentId))).data());
        if (!payment) return;
        const userRef = db().collection(JIGSAW_USERS).doc(payment.account);
        const [user, found] = await Promise.all([tx.get(userRef), tx.get(of(payment.account))]);
        const all = read(found.docs);
        const written = Transactions.after(all, paymentId, event, now, user.exists);
        if (!written.length) return;
        for (const { id, ...transaction } of written) tx.set(transactions().doc(id), transaction);
        if (!user.exists) return;
        const next = [...all.filter((t) => !written.some((w) => w.id === t.id)), ...written];
        tx.update(userRef, { balance: Transactions.balance(next), license: Licenses.from(next) ?? FieldValue.delete() });
      });
    },
  };
}
