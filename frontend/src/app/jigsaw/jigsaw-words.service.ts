import { Injectable, inject, signal } from '@angular/core';
import { LanguageService } from '../core/language.service';
import { JigsawTexts, PictureWords, Translations, Worded } from '../models/shared/jigsaw-texts';
import { JigsawService } from './jigsaw.service';
import { AskQueue } from './ask-queue';

/**
 * **The name and the description of a picture, in the reader's language.** Every place that shows them to a reader asks here (the form that changes a picture shows them as written). A picture that lacks the
 * language is asked to be translated by the service, and the words change on the page when that is done; until then, and when it cannot be done, they are shown as written. The page never talks to the AI.
 */
@Injectable({ providedIn: 'root' })
export class JigsawWords {
  private readonly language = inject(LanguageService).lang;
  private readonly jigsaws = inject(JigsawService);
  /** the translations that came since the pictures were read, by the picture and its words as written */
  private readonly made = signal<ReadonlyMap<string, Translations>>(new Map());
  private readonly queue = new AskQueue();

  /** The words of this picture for the reader. */
  of(jigsaw: Worded & { id: string }): PictureWords {
    const language = this.language();
    const key = JSON.stringify([jigsaw.id, jigsaw.name, jigsaw.description ?? '']);
    const words = { ...jigsaw, translations: { ...this.made().get(key), ...jigsaw.translations } };
    if (JigsawTexts.lacking(words).includes(language)) this.ask(jigsaw.id, key);
    return JigsawTexts.pick(words, language);
  }

  /** A picture was saved: its words are translated now (nothing is asked of the AI when they are as before). A failure is silent: the picture is saved, and it is asked again when it is shown. */
  async saved(id: string): Promise<void> {
    await this.jigsaws.translate(id).catch(() => undefined);
  }

  /** Asked once for each picture and words. */
  private ask(id: string, key: string): void {
    this.queue.ask(key, async () => {
      const translations = await this.jigsaws.translate(id);
      this.made.update((now) => new Map(now).set(key, translations));
    });
  }
}
