import { HttpClient, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { readPreference, writePreference } from '../core/preferences';

// A link to a private picture (`share-link.ts` on the server): the owner asks for its key and sends the link; whoever opens the link has the key kept on their device, and every call about that picture carries it.
// The link of a challenge holds the id of a round, which opens the same: it is kept and sent the same way.

const KEPT = 'jigsaw.shareKeys';
/** the round of the challenge link opened last, for each picture */
const ROUNDS = 'jigsaw.challengeRounds';
const KEY = /^[A-Za-z0-9_-]{32}$/;
const ROUND = /^[A-Za-z0-9_-]{1,40}$/;
const isKept = (form: RegExp) => (value: unknown): value is Record<string, string> => !!value && typeof value === 'object' && Object.values(value as object).every((v) => typeof v === 'string' && form.test(v));
const kept = (name: string, form: RegExp): Record<string, string> => readPreference<Record<string, string>>(name, {}, isKept(form));

/** A link was opened: its key (the part of the address after `#`) is kept for that picture. Whether there was one. */
export function keepShareKey(jigsawId: string, fragment: string | null): boolean {
  const key = /^k=([A-Za-z0-9_-]{32})$/.exec(fragment ?? '')?.[1];
  if (key) writePreference(KEPT, { ...kept(KEPT, KEY), [jigsawId]: key });
  return !!key;
}

/** A challenge link was opened: the id of its round is kept for that picture. */
export function keepChallengeRound(jigsawId: string, playId: string): void {
  if (ROUND.test(playId)) writePreference(ROUNDS, { ...kept(ROUNDS, ROUND), [jigsawId]: playId });
}

/** Whether a link to this picture was opened on this device (its key, or the round of a challenge): it opens the picture for whoever holds it, also when it is in a package they have not got. */
export function holdsLink(jigsawId: string): boolean {
  return !!kept(KEPT, KEY)[jigsawId] || !!kept(ROUNDS, ROUND)[jigsawId];
}

/** Every call about one picture (`/jigsaw/:id...`) carries what the link it was opened with holds, when there is one: its key, or the round of a challenge. */
export const shareKeyInterceptor: HttpInterceptorFn = (req, next) => {
  const about = `${environment.jigsawApi}/jigsaw/`;
  if (!req.url.startsWith(about)) return next(req);
  const id = req.url.slice(about.length).split(/[/?#]/)[0];
  const [key, round] = [kept(KEPT, KEY)[id], kept(ROUNDS, ROUND)[id]];
  return next(key || round ? req.clone({ setHeaders: { ...(key ? { 'X-Jigsaw-Share': key } : {}), ...(round ? { 'X-Jigsaw-Round': round } : {}) } }) : req);
};

/** The owner's side: the key of the link of their picture. */
@Injectable({ providedIn: 'root' })
export class ShareKeyService {
  private readonly http = inject(HttpClient);

  private url(jigsawId: string): string {
    return `${environment.jigsawApi}/jigsaw/${encodeURIComponent(jigsawId)}/share`;
  }

  async key(jigsawId: string): Promise<string> {
    return (await firstValueFrom(this.http.get<{ key: string }>(this.url(jigsawId)))).key;
  }
}
