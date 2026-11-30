import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/** What is needed to read the picture of a jigsaw: its id, when the picture was stored (`PictureVersions`), and its key when it is private or hidden. */
export type ImageOf = { id: string; pictureAt?: number; imageKey?: string };

/** The background picture of a jigsaw, kept by the API in Storage (the picture of a jigsaw is read at `url` and sent by id). */
@Injectable({ providedIn: 'root' })
export class JigsawImageService {
  private readonly http = inject(HttpClient);

  private base(id: string): string {
    return `${environment.jigsawApi}/jigsaw-image/${encodeURIComponent(id)}`;
  }

  /**
   * when each picture this page sent was stored, as the API answered. **When a picture was stored is part of its address** (`pictureAt` of the jigsaw): a browser keeps a picture for a day without asking, so one
   * that is cut anew needs another address. This is for a jigsaw the page read before it sent the picture, whose `pictureAt` is the old one.
   */
  private readonly sentAt = signal<ReadonlyMap<string, number>>(new Map());

  /**
   * where the picture can be read. A jigsaw that is private or hidden has an `imageKey`, which the API gave with
   * the jigsaw to those who may see it: it goes on the address, since a picture is read with `<img src>`, which cannot say who asks. The key is only ever put on an address here, never kept.
   */
  url(jigsaw: ImageOf): string {
    return this.address(jigsaw, '');
  }

  /** where the small copy of the picture can be read: what tiles and lists show (the whole picture is for playing it, looking at it and cutting it) */
  thumbUrl(jigsaw: ImageOf): string {
    return this.address(jigsaw, '/thumb');
  }

  private address(jigsaw: ImageOf, part: '' | '/thumb'): string {
    const at = Math.max(jigsaw.pictureAt ?? 0, this.sentAt().get(jigsaw.id) ?? 0); // the newer of what was read and what was sent
    return `${this.base(jigsaw.id)}${part}?v=${at || 1}${jigsaw.imageKey ? `&k=${encodeURIComponent(jigsaw.imageKey)}` : ''}`;
  }

  /** whether the jigsaw has a picture */
  async has(jigsaw: ImageOf): Promise<boolean> {
    try {
      await firstValueFrom(this.http.head(this.url(jigsaw)));
      return true;
    } catch {
      return false;
    }
  }

  /** sends the original, the whole picture it is cut from (`originalPicture`) */
  uploadOriginal(id: string, file: Blob): Promise<unknown> {
    return firstValueFrom(this.http.put(`${this.base(id)}/original`, file, { headers: { 'Content-Type': file.type || 'application/octet-stream' } }));
  }

  /** the original (its owner's and an admin's to read); null when there is none, as for a picture from before originals were kept. Any other failure is thrown: nothing is then written over. */
  async original(id: string): Promise<Blob | null> {
    try {
      return await firstValueFrom(this.http.get(`${this.base(id)}/original`, { responseType: 'blob' }));
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) return null;
      throw err;
    }
  }

  /** sends the picture (the file itself is the request body; the API finds out what it is) */
  async upload(id: string, file: Blob): Promise<unknown> {
    const answer = await firstValueFrom(this.http.put<{ pictureAt: number }>(this.base(id), file, { headers: { 'Content-Type': file.type || 'application/octet-stream' } }));
    this.sentAt.update((now) => new Map(now).set(id, answer.pictureAt));
    return answer;
  }
}
