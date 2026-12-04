import { TtlCache } from '../core/ttl-cache';

/**
 * **What the home page asked for, kept for a minute**: the pages of the list and the tiles that are not pictures (`FeedService`). Going back to the home page from a picture is then not another round to the service, and the page finds the
 * tile that was pressed last at once (`PlayCards`). Each answer is kept under the question and the account that asked (the lists differ by who asks). **Anything that is written to the API clears it** (`userHeaderInterceptor`: a picture
 * saved or deleted, a package, a heart, a round), so what the person has just done is never missing from the list. **An answer that was on its way when something was written is not kept** (`TtlCache.generation`), so it cannot bring back what the write changed.
 */
export const homeCache = new TtlCache<unknown>(60_000);

/** the question the kept pages answer (the account and the filter or choice, without the page): see `keepFor` */
let scope = '';

/**
 * **The kept pages are for one filter, one choice, one account**: when the question changes in anything but the page (a filter, a search, the favorites or the solved, another account), everything that was kept is dropped, and the list is
 * asked for again. Said before each question; the pages of the same question (one, two, three, back) are kept together.
 */
export function keepFor(question: string): void {
  if (question === scope) return;
  scope = question;
  homeCache.clear();
}
