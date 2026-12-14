import { Injectable, signal } from '@angular/core';
import { Located } from '../app/models/shared/location';

/** What a person had chosen on Add picture when they left it to log on or say who they are. */
export interface HeldDraft {
  readonly file: File;
  readonly name: string;
  readonly description: string;
  readonly located?: Located;
}

/**
 * **The picture that waits while the person goes to say who they are**: the form of a new picture puts it here before it leaves for the account page, and takes it back when it is opened again. In memory only, so it is
 * gone when the page is loaded anew (a sign-in by e-mail link opens a new tab, and starts without it).
 */
@Injectable({ providedIn: 'root' })
export class HeldPicture {
  readonly draft = signal<HeldDraft | null>(null);
}
