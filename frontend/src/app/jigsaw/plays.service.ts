import { Translations } from '../models/shared/jigsaw-texts';
import { PlayLookSetup } from '../models/shared/play-look';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from '../logons/auth.service';
import { JigsawUserService } from './jigsaw-user.service';
import { onItsWay } from './saves-in-flight';
import { JigsawPiece, PieceMove } from '../models/shared/jigsaw';
import { PlayChoice, PlaySettings, PlaySpec } from '../models/shared/play';

/** A play as it is opened: the play, the settings it is played with, and the pieces of the jigsaw as this play has them. */
export interface PlayDetail {
  play: PlaySpec;
  settings: PlaySettings;
  pieces: JigsawPiece[];
  /** only a round that has a cut of its own (a round of a picture): the size of its picture area and its grid (the store is the round's own `storeWidth`); the other rounds have the jigsaw's */
  layout?: { width: number; height: number; gridSize: number };
}

/** A game of a user with the jigsaw it is a game of. */
export interface UserGame {
  play: PlaySpec;
  /** `noShare`: nothing of it may be shared (hidden, or of a hidden package), so no Challenge. `onlyPrivate`: its rounds are private, so there is no choice of who sees them. `packaged`: it is in a package (no Challenge on its rounds in a list) */
  jigsaw: { id: string; name: string; language?: string; translations?: Translations; pictureAt?: number; noShare?: true; onlyPrivate?: true; ownerPublic?: true; untimed?: true; packaged?: true };
}

/** One challenge of the list of challenges (the finished rounds of one picture with the same number of pieces and difficulty): the rounds the asker may see, the shortest time first, and the round the card leads to (`/play/challenge/:jigsawId/:leadId`). `more`: how many rounds there are besides those shown. */
/** Which rounds a list asks for: everybody's public rounds (the Rounds page), or all of the user's own, private too (My rounds). */
export type RoundsScope = 'public' | 'mine';

export interface ChallengeCard {
  /** what makes the rounds one challenge: the number of pieces and the difficulty (the number that names the level) */
  pieces: number;
  snapPercent: number;
  leadId: string;
  jigsaw: UserGame['jigsaw'];
  rounds: PlaySpec[];
  more: number;
  /** the asker's best round of the challenge, when they took part: the one their Challenge button shares */
  mine?: string;
}

/** The plays of a jigsaw (one game of one user each), through the API. A play can only choose the difficulty and the look. */
@Injectable({ providedIn: 'root' })
export class PlaysService {
  private readonly http = inject(HttpClient);
  private readonly users = inject(JigsawUserService);
  private readonly auth = inject(AuthService);

  /** Changing or deleting a round says who asks (the UID of the user who plays, or of the guest): only the player of a round may. */
  private whoAsks(): { 'X-Jigsaw-User': string } {
    return { 'X-Jigsaw-User': this.users.user()?.id ?? this.users.player() ?? '' };
  }

  private base(jigsawId: string): string {
    return `${environment.jigsawApi}/jigsaw/${encodeURIComponent(jigsawId)}/plays`;
  }

  private one(jigsawId: string, playId: string): string {
    return `${this.base(jigsawId)}/${encodeURIComponent(playId)}`;
  }

  /** the rounds of this jigsaw, newest first: of all the users, or of one user (by UID) */
  list(jigsawId: string, userId?: string): Promise<PlaySpec[]> {
    return firstValueFrom(this.http.get<PlaySpec[]>(userId ? `${this.base(jigsawId)}?userId=${encodeURIComponent(userId)}` : this.base(jigsawId)));
  }

  /** the questions about the games of a user that are not answered yet */
  private readonly asking = new Map<string, Promise<UserGame[]>>();

  /** the games of a user (by UID) over all the jigsaws, newest first. Parts of a page that ask at the same moment (the rounds going, the solved marks) share one question: the database is read once. */
  ofUser(userId: string): Promise<UserGame[]> {
    const same = this.asking.get(userId);
    if (same) return same;
    const asked: Promise<UserGame[]> = firstValueFrom(this.http.get<UserGame[]>(`${environment.jigsawApi}/jigsaw-users/${encodeURIComponent(userId)}/plays`)).finally(() => {
      if (this.asking.get(userId) === asked) this.asking.delete(userId);
    });
    this.asking.set(userId, asked);
    return asked;
  }

  /**
   * **The two lists of rounds, one reader** (`GET /jigsaw-rounds?scope=`): the Rounds page asks for the `public` ones (everybody's public rounds), My rounds for the `mine` (all of the user's own, public and private). The last worked on first, a part
   * at a time: `next` of one answer is the `before` of the next (none: no more).
   */
  rounds(scope: RoundsScope, before?: number, account?: string): Promise<{ games: UserGame[]; next?: number }> {
    return firstValueFrom(this.http.get<{ games: UserGame[]; next?: number }>(`${environment.jigsawApi}/jigsaw-rounds?${this.listQuery(scope, before, account)}`));
  }

  /** the challenges of the same two lists, one entry for each, the one with the latest work first, a part at a time: `next` of one answer is the `before` of the next (none: no more) */
  challenges(scope: RoundsScope, before?: number, account?: string): Promise<{ challenges: ChallengeCard[]; next?: number }> {
    return firstValueFrom(this.http.get<{ challenges: ChallengeCard[]; next?: number }>(`${environment.jigsawApi}/jigsaw-challenges?${this.listQuery(scope, before, account)}`));
  }

  /** (`account`: only those on the pictures of that account) */
  private listQuery(scope: RoundsScope, before?: number, account?: string): string {
    return `scope=${scope}${before === undefined ? '' : `&before=${before}`}${account === undefined ? '' : `&account=${encodeURIComponent(account)}`}`;
  }

  /** the whole challenge of a round (its page): every finished round of that size and difficulty the asker may see, the shortest time first */
  challengeOf(jigsawId: string, playId: string): Promise<{ rounds: PlaySpec[]; private: boolean }> {
    return firstValueFrom(this.http.get<{ rounds: PlaySpec[]; private: boolean }>(`${environment.jigsawApi}/jigsaw-challenges/${jigsawId}/${playId}`));
  }

  /** whether anyone has started a game of the jigsaw (if not, the whole jigsaw can still be edited) */
  async played(jigsawId: string): Promise<boolean> {
    return (await this.summary(jigsawId)).played;
  }

  /** how much the jigsaw has been played: whether at all, how many rounds, and by how many accounts */
  summary(jigsawId: string): Promise<{ played: boolean; rounds: number; players: number }> {
    return firstValueFrom(this.http.get<{ played: boolean; rounds: number; players: number }>(`${this.base(jigsawId)}/summary`));
  }

  /** starts a game: the pieces are scattered, the difficulty is copied from the jigsaw; a picture is cut as chosen (the number of pieces and the difficulty) */
  start(jigsawId: string, userId: string, choice?: PlayChoice): Promise<PlaySpec> {
    this.asking.clear(); // (a question on its way does not know the rounds as they are after this)
    return firstValueFrom(this.http.post<PlaySpec>(this.base(jigsawId), { userId, ...choice }, { headers: { 'X-Jigsaw-User': userId } }));
  }

  /** takes the challenge of a round: starts one with its exact cut, difficulty and clock (a ready jigsaw is the same for everybody), public or private as the challenge is */
  startLike(jigsawId: string, userId: string, playId: string): Promise<PlaySpec> {
    this.asking.clear();
    return firstValueFrom(this.http.post<PlaySpec>(this.base(jigsawId), { userId, challengeOf: playId }, { headers: { 'X-Jigsaw-User': userId } }));
  }

  /** starts this round over: the pieces are scattered anew and the time played is nothing again */
  restart(jigsawId: string, playId: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`${this.one(jigsawId, playId)}/restart`, {}, { headers: this.whoAsks() }));
  }

  /** the round is made private (only its player sees it) or public again */
  setPrivate(jigsawId: string, playId: string, isPrivate: boolean): Promise<PlaySpec> {
    return firstValueFrom(this.http.patch<PlaySpec>(`${this.one(jigsawId, playId)}/privacy`, { private: isPrivate }, { headers: this.whoAsks() }));
  }

  /** the table and the sound of this round only, or null: the round follows the player's preference again */
  setLook(jigsawId: string, playId: string, look: PlayLookSetup | null): Promise<PlaySpec> {
    return firstValueFrom(this.http.patch<PlaySpec>(`${this.one(jigsawId, playId)}/look`, { look }, { headers: this.whoAsks() }));
  }

  get(jigsawId: string, playId: string): Promise<PlayDetail> {
    return firstValueFrom(this.http.get<PlayDetail>(this.one(jigsawId, playId)));
  }

  /** where pieces are now (and how wide the store has grown to) */
  move(jigsawId: string, playId: string, moves: PieceMove[], storeWidth?: number): Promise<{ matched: number; total: number; status: string }> {
    return onItsWay(firstValueFrom(this.http.patch<{ matched: number; total: number; status: string }>(`${this.one(jigsawId, playId)}/positions`, { moves, ...(storeWidth ? { storeWidth } : {}) }, { headers: this.whoAsks() })));
  }

  /** The same, for the moment the page is being closed (see `sendWhileLeaving`). */
  moveWhileLeaving(jigsawId: string, playId: string, moves: PieceMove[]): Promise<void> {
    return onItsWay(this.sendWhileLeaving(jigsawId, playId, { moves }));
  }

  /**
   * A save of the positions that goes on after the page is gone (`keepalive`; nothing waits for it before the page goes). It is not an `HttpClient` call, so no interceptor sees it: it says who asks and carries the
   * token of the login itself, without which an account that needs a login is turned down. Rejected when nothing was saved, for a page that is only hidden and tries again.
   */
  private async sendWhileLeaving(jigsawId: string, playId: string, body: { moves: PieceMove[]; elapsedMs?: number }): Promise<void> {
    const headers = { 'Content-Type': 'application/json', ...this.whoAsks(), ...this.auth.headersNow() };
    // sent before the first wait, while the page is still there to send it
    const response = await fetch(`${this.one(jigsawId, playId)}/positions`, { method: 'PATCH', headers, body: JSON.stringify(body), keepalive: true });
    if (!response.ok) throw new Error(`Not saved: ${response.status}`);
  }

  /** how long the round has been played, so far (it only grows on the server) */
  saveTime(jigsawId: string, playId: string, elapsedMs: number): Promise<unknown> {
    return onItsWay(firstValueFrom(this.http.patch(`${this.one(jigsawId, playId)}/positions`, { moves: [], elapsedMs }, { headers: this.whoAsks() })));
  }

  /** The same, for the moment the page is being closed or hidden: the request goes on after the page is gone. */
  saveTimeWhileLeaving(jigsawId: string, playId: string, elapsedMs: number): Promise<void> {
    return onItsWay(this.sendWhileLeaving(jigsawId, playId, { moves: [], elapsedMs }));
  }

  /** Takes away all the rounds of a jigsaw, also other players' (only its owner can): the jigsaw can then be changed again. */
  removeAll(jigsawId: string): Promise<unknown> {
    this.asking.clear();
    return firstValueFrom(this.http.delete(this.base(jigsawId), { headers: this.whoAsks() }));
  }

  /** Deletes a round. One that is there no more (it went with its picture, say) is deleted too, as far as the person is concerned. */
  async remove(jigsawId: string, playId: string): Promise<void> {
    this.asking.clear();
    try {
      await firstValueFrom(this.http.delete(this.one(jigsawId, playId), { headers: this.whoAsks() }));
    } catch (err) {
      if (!(err instanceof HttpErrorResponse && err.status === 404)) throw err;
    }
  }
}
