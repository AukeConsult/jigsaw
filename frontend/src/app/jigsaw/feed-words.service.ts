import { Injectable, inject, signal } from '@angular/core';
import { LanguageService } from '../core/language.service';
import { FeedItems, FeedText, FeedTexts, KeptItem } from '../models/shared/feed-item';
import { FeedService } from './feed.service';

/** how many tiles are translated at once: the rest wait */
const AT_ONCE = 3;

/**
 * **The words of a tile (information, offer, package) in the reader's language.** Every place that shows a tile's title, text or mark to a reader asks here: a tile whose words lack the language (it came after the
 * tile was saved, or an earlier translation failed) is asked to be translated by the service, and the words change on the page when that is done; until then, and when it cannot be done, the tile shows its master
 * language. The page never talks to the AI. (The same as `JigsawWords` is for a picture.)
 */
@Injectable({ providedIn: 'root' })
export class FeedWords {
  private readonly language = inject(LanguageService).lang;
  private readonly feed = inject(FeedService);
  /** the words that came since the tiles were read, by tile, with the master words they were made from */
  private readonly made = signal<ReadonlyMap<string, { hash: string; texts: FeedText[] }>>(new Map());
  private readonly asked = new Set<string>();
  private readonly waiting: (() => Promise<void>)[] = [];
  private running = 0;

  /** The tile with the words that were made since it was read (the same tile when nothing was made); a tile that is a picture is as it is. */
  of<T extends { id: string }>(item: T): T {
    if (!(item instanceof KeptItem)) return item;
    const master = FeedTexts.entryOf(item.data.texts, item.data.masterLanguage);
    if (!master) return item;
    const hash = FeedTexts.hashOf(master);
    const made = this.made().get(item.id);
    const shown = made && made.hash === hash ? (FeedItems.of({ ...item.data, texts: made.texts }) as unknown as T) : item;
    if (FeedItems.toTranslate((shown as unknown as KeptItem).data).includes(this.language())) this.ask(item.id, hash);
    return shown;
  }

  /** Asked once for each tile and words; later, not while the page is being drawn. */
  private ask(id: string, hash: string): void {
    const key = JSON.stringify([id, hash]);
    if (this.asked.has(key)) return;
    this.asked.add(key);
    this.waiting.push(async () => {
      const texts = await this.feed.translate(id);
      this.made.update((now) => new Map(now).set(id, { hash, texts }));
    });
    setTimeout(() => this.next());
  }

  private next(): void {
    if (this.running >= AT_ONCE) return;
    const job = this.waiting.shift();
    if (!job) return;
    this.running++;
    void job()
      .catch(() => undefined)
      .finally(() => {
        this.running--;
        this.next();
      });
  }
}
