import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { rememberGuestId, storedGuestId } from '../core/stored-user';
import { savesArrived } from './saves-in-flight';

/**
 * **The guest of this device** (`models/shared/guest.ts`): who rounds are played by while no account is chosen. It is made only when a round is started, kept on the device (`jigsaw.guestId`), and its rounds move to
 * the account when the person makes one. Who plays a round is asked of `JigsawUserService.player`.
 */
@Injectable({ providedIn: 'root' })
export class GuestService {
  private readonly http = inject(HttpClient);

  /** the guest of this device (null: none) */
  readonly id = signal<string | null>(storedGuestId());
  private checked: Promise<void> | null = null;
  private making: Promise<string> | null = null;

  private keep(id: string | null): void {
    rememberGuestId(id);
    this.id.set(id);
  }

  /** Tells the server the guest is still here (once); a guest that is gone (not used for long) is forgotten. */
  load(): Promise<void> {
    this.checked ??= (async () => {
      const id = this.id();
      if (!id) return;
      try {
        await firstValueFrom(this.http.post(`${environment.jigsawApi}/jigsaw-guests/${encodeURIComponent(id)}/used`, {}));
      } catch (err) {
        if (err instanceof HttpErrorResponse && err.status === 404) this.keep(null);
      }
    })();
    return this.checked;
  }

  /** The guest of this device, made when there is none (asked for twice at once, one is made). */
  async make(): Promise<string> {
    await this.load();
    const id = this.id();
    if (id) return id;
    this.making ??= firstValueFrom(this.http.post<{ id: string }>(`${environment.jigsawApi}/jigsaw-guests`, {}))
      .then((made) => {
        this.keep(made.id);
        return made.id;
      })
      .finally(() => (this.making = null));
    return this.making;
  }

  /** The guest's rounds become those of this account, which was just made. The guest is forgotten when none is left; a failure leaves it as it was. */
  async moveTo(userId: string): Promise<void> {
    const guestId = this.id();
    if (!guestId) return;
    await savesArrived(); // a move still on its way would be refused once its round is the account's
    try {
      const url = `${environment.jigsawApi}/jigsaw-users/${encodeURIComponent(userId)}/take-guest`;
      const { kept } = await firstValueFrom(this.http.post<{ kept: number }>(url, { guestId }, { headers: { 'X-Jigsaw-User': userId } }));
      if (!kept) this.keep(null);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) this.keep(null); // no such guest any more
    }
  }
}
