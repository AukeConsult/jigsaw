import { Reasons } from '../models/shared/reasons';
import { apiError } from './api-error';
import { tr } from './i18n';

/**
 * Why something was refused, **in the person's language**: the API and the rules of the model say it in English, and every page that shows it goes through here (`Reasons`, `reasons.json`; the
 * `LanguageService` loads that file). A sentence that is not on the list is never shown: the page's own words (`otherwise`), or only that it did not work.
 */
export function reasonText(sentence: string | null | undefined, otherwise?: string): string {
  if (!sentence) return otherwise ?? '';
  const found = Reasons.read(sentence);
  if (found) return tr(`reasons.${found.key}`, sentence, found.values);
  return otherwise ?? tr('reasons.other', 'That did not work: try again.');
}

/** The same of a call to the API that failed; `otherwise` where it gave no reason that is on the list. */
export function refusalText(err: unknown, otherwise: string): string {
  return reasonText(apiError(err), otherwise);
}
