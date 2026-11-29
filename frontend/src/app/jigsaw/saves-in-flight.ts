// The saves of rounds that are on their way to the server. The rounds of a guest become those of an account only when these have arrived (`JigsawUserService.takeGuestRounds`): a save that came after would be refused,
// since the round is then no longer the guest's, and the move in it would be lost.

const waiting = new Set<Promise<unknown>>();
/** the longest anything waits for them (milliseconds): a save that hangs must not stop a person for good */
const AT_MOST_MS = 30_000;

/** A save that has been sent: it is given back as it is, and known of until it has been answered. */
export function onItsWay<T>(save: Promise<T>): Promise<T> {
  waiting.add(save);
  const answered = () => void waiting.delete(save);
  save.then(answered, answered);
  return save;
}

/** Resolves when every save that is on its way now has been answered, well or not. */
export async function savesArrived(): Promise<void> {
  await Promise.race([Promise.allSettled([...waiting]), new Promise((resolve) => setTimeout(resolve, AT_MOST_MS))]);
}
