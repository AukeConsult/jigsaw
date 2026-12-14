import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { LanguageService } from '../../../app/core/language.service';
import { MAX_PICTURE_BYTES, fitPicture, originalPicture } from '../../../app/jigsaw/fit-picture';
import { CropChoice } from '../../../app/jigsaw/picture-cropper/picture-cropper';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawMaker } from '../../../app/jigsaw/jigsaw-maker';
import { readPreference, writePreference } from '../../../app/core/preferences';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { PlaysService } from '../../../app/jigsaw/plays.service';
import { Classifications } from '../../../app/models/shared/classification';
import { Located, Locations } from '../../../app/models/shared/location';
import { LocationService } from '../../../app/jigsaw/location.service';
import { JigsawLanguages } from '../../../app/models/shared/language';
import { CutShape, CutShapes } from '../../../app/models/shared/cut-shape';
import { PictureCrop, SourceRect } from '../../../app/models/shared/geometry';
import { JigsawCut } from '../../../app/models/shared/jigsaw';
import { JigsawKind, JigsawKinds } from '../../../app/models/shared/jigsaw-kind';
import { JIGSAW_MAX_NAME, JIGSAW_MAX_PICTURE_NAME, JigsawInput, JigsawSettings, JigsawSpec, JigsawVisibility } from '../../../app/models/shared/jigsaw-settings';
import { JigsawMotives, MotiveLevel } from '../../../app/models/shared/motive';
import { tr } from '../../../app/core/i18n';
import { PlayListFilter } from '../../play-list-filter';
import { CutChoice } from './cut-choice';
import { SIZE_PRESETS, nearestSize } from '../../../app/jigsaw/size-presets';
import { reasonText, refusalText } from '../../../app/core/reason';

/** how long after the last change a picture that is there is saved */
const AUTOSAVE_PAUSE_MS = 800;

/** The preview of the picture is small. */
const PREVIEW_BYTES = 300 * 1024;

/** What was chosen for the last picture (rule 12 of `CLAUDE.md`): what is made, its size, and for a ready jigsaw its pieces, difficulty and clock; the name, picture and description belong to that picture and are not kept. */
interface NewPictureDefaults {
  kind: JigsawKind;
  pieces: string;
  snapPercent: number;
  timed: boolean;
  /** the size: 'whole' or a standard size (a form kept before it was kept has none) */
  shape?: string;
  /** the shape of the pieces of a ready jigsaw (a form kept before there was one has none: classic) */
  cutShape?: CutShape;
}
const DEFAULTS_KEY = 'play.newPicture';
const isDefaults = (v: unknown): v is NewPictureDefaults | null => {
  const d = v as Partial<NewPictureDefaults> | null;
  return v === null || (!!d && typeof d === 'object' && JigsawKinds.is(d.kind) && typeof d.pieces === 'string' && typeof d.snapPercent === 'number' && Number.isFinite(d.snapPercent) && typeof d.timed === 'boolean' && (d.shape === undefined || typeof d.shape === 'string') && (d.cutShape === undefined || CutShapes.is(d.cutShape)));
};

/**
 * The logic of the form of a picture (`play-picture-form`), for adding one and for changing one: **a picture, or a ready jigsaw.** A picture file
 * is chosen, and **one size for both** (`sizeKey`: the whole picture at its own size, `JigsawKinds.pictureSize`, or a standard size it is cut to), with one cut that the person may adjust, which stays when they change what is made.
 * For a picture the pieces and the difficulty are chosen in each round; a ready jigsaw has them here (`CutChoice`: pieces, difficulty, clock) and is cut into pieces that are kept. It gets a name, a description, a language, categories, a motive difficulty and who sees it, and it is
 * saved: the jigsaw document, then its picture. If a step fails what was made
 * is taken away again: nothing half made is left. **The AI looks at a new picture, and at one whose picture file was replaced, as it is saved** (there is nothing to press), and fills what is empty of the name, the categories and the motive difficulty (`fillByAi`; never the description). **The words are translated as the picture is saved** (`JigsawWords.saved`). **A picture that is there saves itself** a pause after the last change (every field; `autoSave`): there is no Save to press. **A picture that is there**: when rounds have been played of it, its owner can take them all away to change what the rounds share; a new size or number of pieces cuts the saved picture again. When it is saved its categories and who sees it (private to begin with) are added to the filter of the picture list (`PlayListFilter`), so the new picture is not left out of the list. The page (`add-picture`) provides a new one of these, so it starts empty each time.
 */
@Injectable()
export class NewPicture {
  private readonly jigsaws = inject(JigsawService);
  private readonly texts = inject(JigsawWords);
  private readonly images = inject(JigsawImageService);
  private readonly maker = inject(JigsawMaker);
  private readonly users = inject(JigsawUserService);
  private readonly plays = inject(PlaysService);
  private readonly listFilter = inject(PlayListFilter);

  /** the picture file that was chosen, and a small picture of it to look at (null: none yet) */
  readonly file = signal<File | null>(null);
  readonly preview = signal<string | null>(null);
  /** what is made: a picture (the pieces and the difficulty are chosen in each round) or a ready jigsaw (chosen here) */
  readonly kind = signal<JigsawKind>('picture');
  readonly isPicture = computed(() => this.kind() === 'picture');
  /** how a ready jigsaw is cut into pieces */
  readonly choice = new CutChoice();
  /** the size of the whole picture (its own), and the part of the file that is used: signals, so what depends on them is worked out again when the picture is read */
  private readonly size = signal({ width: 800, height: 600 });
  private readonly cut = signal<SourceRect | null>(null);
  /** the shape (width / height) the cut was found for */
  private readonly cutShape = signal(0);
  /** the cropper is open: the person adjusts the part of the picture that is used, and turns it; it opens only when they ask for it */
  readonly cropping = signal(false);
  /** what the cropper cuts: the whole picture (the file chosen, or the original of a saved one) */
  readonly cropFile = signal<File | null>(null);
  /** the file that was chosen, whole and unturned: what is kept as the original */
  private source: File | null = null;
  readonly sizePresets = SIZE_PRESETS;
  /** the size chosen in the list, the same for a picture and for a ready jigsaw: 'whole' (the picture as it is) or a standard size that it is cut to */
  readonly sizeKey = signal<string>('whole');
  /** the size that is asked for: the standard size, else the whole picture's own */
  private readonly asked = computed(() => this.sizePresets.find((p) => p.key === this.sizeKey()) ?? this.size());
  /** the size of the picture area: for a picture the one asked for, for a ready jigsaw the one that comes out of the pieces */
  readonly width = computed(() => (this.isPicture() ? this.asked().width : this.choice.width()));
  readonly height = computed(() => (this.isPicture() ? this.asked().height : this.choice.height()));

  readonly name = signal('');
  readonly description = signal('');
  /** **the base language of the picture**, what its name and description are written in: for a new one the language the app is shown in, and the same ever after */
  readonly language = signal(inject(LanguageService).lang());
  /** its name, as the form says in which language to write */
  readonly languageName = computed(() => JigsawLanguages.nameOf(this.language()));
  readonly categories = signal<string[]>([]);
  readonly motive = signal('');
  /** where it is from (`Locations`) */
  readonly located = signal<Located>({});
  /** the chosen photo says where it was taken and the person has not answered yet: offered, never taken by itself */
  readonly photoPlace = signal<Located | null>(null);
  private readonly places = inject(LocationService);
  /** who sees it: a new one is private to begin with (only its owner) until its owner makes it hidden, or public (a publisher) */
  readonly visibility = signal<JigsawVisibility>('owner');
  /** the picture that is open belongs to a package */
  readonly inPackage = signal(false);
  /** the account that plays owns it (it follows the account: when the page is opened afresh the account is read a moment after the page is made) */
  readonly ownerUid = computed(() => this.users.user()?.id ?? '');

  /** the picture that is changed (null: a new one is made), as it was when the page opened, and whether it is being read */
  readonly editId = signal<string | null>(null);
  private original: JigsawSpec | null = null;
  readonly loading = signal(false);
  /** there is no such picture */
  readonly missing = signal(false);
  /** rounds have been played of it: the picture, its size and its cut can not be changed any more */
  readonly played = signal(false);
  private readonly ownerOfPicture = signal<string | undefined>(undefined);
  /** **only the owner of a picture changes it** (an admin too): a picture that is somebody else's can be looked at here, never changed; a new picture is always the user's own */
  readonly mayChange = computed(() => !this.editId() || (!!this.users.user() && this.users.user()!.id === this.ownerOfPicture()) || this.users.isAdmin());
  /** the picture is another player's: nothing can be changed */
  readonly readOnly = computed(() => !!this.editId() && !this.loading() && !this.mayChange());
  /** nothing in the form can be changed: the picture is another player's */
  /** **rounds have been played of the picture: the picture itself can not be changed** (the name, the description, the categories and who sees it can) */
  readonly locked = computed(() => !!this.editId() && !this.readOnly() && this.played());
  /** the picture file, the size and the cut can be changed: a new picture, or one of the user's own that nobody has played */
  readonly canChangePicture = computed(() => !this.editId() || (this.mayChange() && !this.played()));

  readonly saving = signal(false);
  /** the AI is looking at the picture that was just saved */
  readonly analysing = signal(false);
  /** a picture file was chosen here (not the saved picture read to be cut again) */
  private readonly replaced = signal(false);
  /** the person has adjusted the cut in the cropper */
  private readonly adjusted = signal(false);
  readonly error = signal('');
  /** the id of the picture that was saved (null: nothing yet, or the last save failed) */
  readonly savedId = signal<string | null>(null);
  /** the AI filled something in at the last save: the person is told to look it over */
  readonly filledByAi = signal(false);
  /** what the person had chosen when the picture was read or last saved (null: a new picture, or not read yet) */
  private readonly kept = signal<string | null>(null);
  /** what the person has chosen now: all that a save would change (the size, the pieces and the cut as they are asked for, not as they are worked out) */
  private readonly values = computed(() => [this.name().trim(), this.description().trim(), [...this.categories()].sort(), this.motive(), this.visibility(), this.sizeKey(), this.choice.pieceChoice(), this.choice.snapPercent(), this.choice.timed(), this.choice.cutShape(), Locations.kept(this.located())]);
  private readonly choices = computed(() => JSON.stringify([...this.values(), this.replaced(), this.adjusted()]));
  /** what is kept once these values are saved, with their picture file: nothing new is waiting then */
  private static savedAs(values: readonly unknown[]): string {
    return JSON.stringify([...values, false, false]);
  }
  /** **there is something to save**: always for a new picture, and for one that is there only when something differs from what is saved */
  readonly changed = computed(() => !this.editId() || (this.kept() !== null && this.kept() !== this.choices()));
  /** the picture was saved here a moment ago */
  private readonly savedHere = signal(false);
  /** **it was saved and nothing has been changed since**: the person stays on the form to look at what was saved */
  readonly justSaved = computed(() => this.savedHere() && !this.changed());

  /** the jigsaw as it will look at the top of the page (`app-jigsaw-header`): what the form says so far */
  readonly draft = computed(() => ({ id: this.editId() ?? '', ...this.settings(this.name().trim()) }) as JigsawSpec);

  /** why the settings are not allowed besides a missing name ('' when they are): the rules of the model (`JigsawSettings`), the same as the page's */
  readonly problem = computed(() => (this.file() || this.editId() ? new JigsawSettings(this.settings(this.nameOrFile())).error() : ''));
  /** a picture is there (with its cut, for a ready jigsaw) and nothing is wrong */
  private readonly canAdd = computed(() => !!this.file() && !!this.cut() && (!!this.ownerUid() || this.users.mayBecomeAnonymous()) && !this.saving() && !this.problem()); // (a visitor gets an account as they save)
  /** Save needs a picture; a picture that is there also needs a name (a new one with none gets it from the AI) */
  readonly canSave = computed(() =>
    this.editId()
      ? this.mayChange() && !this.loading() && !this.saving() && !this.analysing() && !!this.name().trim() && !this.problem() && (!this.file() || !!this.cut())
      : this.canAdd(),
  );

  constructor() {
    // the form starts with what was chosen for the last picture, and what is chosen now is kept for the next
    const saved = readPreference<NewPictureDefaults | null>(DEFAULTS_KEY, null, isDefaults);
    if (saved) {
      this.kind.set(saved.kind);
      this.sizeKey.set(this.sizePresets.some((p) => p.key === saved.shape) ? saved.shape! : 'whole');
      this.choice.fitTo(this.asked());
      this.choice.choosePieces(saved.pieces);
      this.choice.snapPercent.set(saved.snapPercent);
      this.choice.timed.set(saved.timed);
      this.choice.cutShape.set(CutShapes.of(saved.cutShape));
    }
    effect(() => {
      if (this.editId()) return; // what a saved picture has is not what was chosen for a new one
      writePreference(DEFAULTS_KEY, { kind: this.kind(), pieces: this.choice.pieceChoice(), snapPercent: this.choice.snapPercent(), timed: this.choice.timed(), shape: this.sizeKey(), cutShape: this.choice.cutShape() } satisfies NewPictureDefaults);
    });
    // a picture that is there is saved a pause after the last change; the pause starts again at each one, and waits while words are typed or the cut is adjusted
    effect(() => {
      this.choices();
      const wait = this.typing() || this.cropping();
      const due = this.due();
      clearTimeout(this.timer);
      if (due && !wait) this.timer = setTimeout(() => void this.autoSave(), AUTOSAVE_PAUSE_MS);
    });
  }

  /**
   * The picture that is changed is read: its settings fill the form, and its picture is shown. It can be looked at by anybody who may see it; **only its owner can change it**, and not its picture, size or cut when rounds
   * have been played of it.
   */
  async load(id: string): Promise<void> {
    this.editId.set(id);
    this.loading.set(true);
    try {
      const jigsaw = await this.jigsaws.get(id);
      if (!jigsaw) return void this.missing.set(true);
      this.original = jigsaw;
      this.ownerOfPicture.set(jigsaw.ownerUid);
      this.kind.set(JigsawKinds.of(jigsaw));
      this.name.set(jigsaw.name);
      this.description.set(jigsaw.description ?? '');
      this.language.set(JigsawLanguages.of(jigsaw));
      this.categories.set(jigsaw.categories ?? []);
      this.motive.set(jigsaw.motive ?? '');
      this.located.set(Locations.kept(jigsaw));
      this.visibility.set(jigsaw.visibility ?? 'everyone');
      this.inPackage.set(!!jigsaw.packageId);
      this.size.set({ width: jigsaw.width, height: jigsaw.height });
      // a saved picture is whole at the size it has; a saved ready jigsaw shows the standard size nearest to its own
      this.sizeKey.set(JigsawKinds.isPicture(jigsaw) ? 'whole' : nearestSize(jigsaw.width, jigsaw.height));
      if (!JigsawKinds.isPicture(jigsaw)) this.choice.show(jigsaw);
      this.played.set(await this.plays.played(id).catch(() => false));
      this.setPreview(this.images.url(jigsaw));
      this.kept.set(this.choices());
    } catch {
      this.error.set(tr('play.picture.couldNotRead', 'Could not read the picture: try again.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** the name or the description is being typed: it is saved when the typing is done, not at each pause in it (the words are translated as they are saved) */
  readonly typing = signal(false);
  /** a change was saved by itself and nothing has been saved or has failed since */
  readonly autoSaved = signal(false);
  /** told after a save by itself (the page reads the picture again) */
  onAutoSaved: () => unknown = () => undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** the save that is going */
  private running: Promise<unknown> = Promise.resolve();
  /** what a save that failed was of: it is not tried again until something else changes (or the person asks) */
  private failed: string | null = null;

  /** there is a change of a picture that is there which can be saved now */
  private due(): boolean {
    return !!this.editId() && this.changed() && this.canSave() && this.choices() !== this.failed;
  }

  /** What is waiting is saved now (nothing waiting: nothing happens). */
  async autoSave(): Promise<void> {
    clearTimeout(this.timer);
    if (!this.due()) return;
    const of = this.choices();
    const job = this.saveEdit().then((done) => {
      this.failed = done ? null : of;
      this.autoSaved.set(done);
      if (done) this.onAutoSaved();
    });
    this.running = job;
    await job;
  }

  /** The form is left: the save that is going is waited for, and what was changed meanwhile is saved too. */
  async flush(): Promise<void> {
    await this.running;
    await this.autoSave();
  }

  /** "Save changes" after a save that did not go through. */
  async retry(): Promise<void> {
    this.failed = null;
    await this.autoSave();
  }

  /** A picture that is there has a name: an empty field gets back the one that is saved. */
  keepName(): void {
    if (this.editId() && !this.name().trim()) this.name.set(this.original?.name ?? '');
  }

  /** The form says what is saved now: for a new picture that was just saved, on its own page (`ai`: the AI filled something in). */
  markSaved(ai: boolean): void {
    this.filledByAi.set(ai);
    this.kept.set(this.choices());
    this.savedHere.set(true);
  }

  /** A save begins: nothing said about the one before holds. */
  private begin(): void {
    this.savedId.set(null);
    this.savedHere.set(false);
    this.autoSaved.set(false);
    this.filledByAi.set(false);
    this.error.set('');
    this.saving.set(true);
  }

  /** A picture file was chosen in a file field (or taken with the camera of a phone). */
  async choose(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // so the same file can be chosen again
    if (file) await this.use(file);
  }

  /** This is the picture file, chosen or just taken: it is fitted to the size that is chosen, by itself. */
  /** the picture file as it was chosen (null: none) */
  chosenFile(): File | null {
    return this.source ?? this.file();
  }

  async use(file: File): Promise<void> {
    if (!this.canChangePicture()) return;
    this.error.set('');
    this.replaced.set(true);
    this.cut.set(null); // the cut of another picture says nothing about this one
    this.adjusted.set(false);
    this.source = file;
    this.file.set(file);
    void this.readPhoto(file);
    await this.fit(file);
  }

  /** Where the photo was taken, when its file says so and the picture does not say where it is from. It is read on the device, before the picture is redrawn (which leaves such things out). */
  private async readPhoto(file: File): Promise<void> {
    this.photoPlace.set(null);
    if (this.located().location) return;
    const found = await this.places.fromPhoto(file);
    if (this.source === file) this.photoPlace.set(found);
  }

  /** "Use it": the country of the photo and roughly where in it. */
  usePhotoPlace(): void {
    const offer = this.photoPlace();
    if (!offer?.location) return;
    this.located.set(Locations.kept(offer));
    this.photoPlace.set(null);
  }

  /** What is made was chosen: the size and the cut stay (a ready jigsaw, a whole number of pieces, can have a slightly different shape: the cut follows it). */
  async chooseKind(kind: JigsawKind): Promise<void> {
    if (kind === this.kind() || this.editId()) return; // what a picture is made as is not changed afterwards
    this.kind.set(kind);
    const file = this.file();
    if (file) await this.fit(file);
  }

  /** A size was chosen (the same for both kinds): the picture is fitted to the shape. */
  async chooseSize(key: string): Promise<void> {
    if (!this.canChangePicture() || !(await this.useSaved())) return;
    this.adjusted.set(false); // a size that is chosen takes the place of a cut of the person's own
    this.sizeKey.set(key);
    this.choice.fitTo(this.asked());
    const file = this.file();
    if (file) await this.fit(file);
  }

  /** A number of pieces was chosen. A saved jigsaw is cut again; when the shape comes out a little different, the picture is fitted to it. */
  async choosePieces(key: string): Promise<void> {
    if (!this.canChangePicture() || !(await this.useSaved())) return;
    this.choice.choosePieces(key);
    const file = this.file();
    if (file) await this.fit(file);
  }

  /** A shape of the pieces was chosen. A saved jigsaw is cut again. */
  async chooseCutShape(shape: CutShape): Promise<void> {
    if (!this.canChangePicture() || !(await this.useSaved())) return;
    this.choice.cutShape.set(shape);
  }

  /** To cut a saved picture again when no new file is chosen, the saved picture is read and stands as the chosen file, whole (it is cut to its shape already). False when it could not be read. */
  private async useSaved(): Promise<boolean> {
    const saved = this.original;
    if (!saved || this.file()) return true;
    try {
      const blob = await this.savedBlob(saved);
      const bitmap = await createImageBitmap(blob);
      this.cut.set({ x: 0, y: 0, w: bitmap.width, h: bitmap.height });
      bitmap.close();
      this.cutShape.set(saved.width / saved.height);
      this.file.set(new File([blob], saved.pictureName ?? '', { type: blob.type }));
      return true;
    } catch {
      this.error.set(tr('play.picture.couldNotRead', 'Could not read the picture: try again.'));
      return false;
    }
  }

  /** the saved picture as it is */
  private async savedBlob(saved: JigsawSpec): Promise<Blob> {
    const response = await fetch(this.images.url(saved));
    if (!response.ok) throw new Error();
    return response.blob();
  }

  /**
   * **The original is there before the picture is written over**: a new file that was chosen is the original from now on; a new cut of the saved picture leaves the original as it is, and a picture from before
   * originals were kept has itself kept as one first.
   */
  private async keepOriginal(id: string): Promise<void> {
    if (this.replaced() && this.source) await this.images.uploadOriginal(id, await originalPicture(this.source));
    else if (this.original && !(await this.images.original(id))) await this.images.uploadOriginal(id, await this.savedBlob(this.original));
  }

  /** "Delete all rounds" was pressed and waits for "Yes" */
  readonly confirmingReset = signal(false);

  /** All the rounds of the picture are taken away (also other players'), so its picture, size and cut can be changed. True when it was done. */
  async resetRounds(): Promise<boolean> {
    const id = this.editId();
    if (!id || !this.mayChange() || this.saving()) return false;
    this.saving.set(true);
    this.error.set('');
    try {
      await this.plays.removeAll(id);
      this.played.set(false);
      return true;
    } catch {
      this.error.set(tr('jigsawPage.couldNotResetRounds', 'Could not take away the games: only its owner can.'));
      return false;
    } finally {
      this.saving.set(false);
      this.confirmingReset.set(false);
    }
  }

  /**
   * The AI looks at the picture that was just kept and fills what is empty (`Classifications.fill`): the name (in the base language of the picture), the categories and the motive difficulty; what the
   * person typed or chose stays, and when nothing is empty the AI is not asked. The picture is saved already, so when the AI (or keeping what it said) fails, nothing is said and the picture stays as it was saved.
   */
  private async fillByAi(id: string, storeWidth?: number): Promise<readonly unknown[] | null> {
    const motive = this.motive();
    const has = { name: this.name(), categories: this.categories(), motive: JigsawMotives.is(motive) ? (motive as MotiveLevel) : undefined, ...this.located() };
    if (!Classifications.lacks(has)) return null;
    this.analysing.set(true);
    try {
      const fill = Classifications.fill(has, await this.jigsaws.classify(id, false));
      if (!Object.keys(fill).length) return null;
      this.filledByAi.set(true);
      if (fill.name) this.name.set(fill.name);
      if (fill.categories) this.categories.set(fill.categories);
      if (fill.motive) this.motive.set(fill.motive);
      if (fill.location || fill.place || fill.spot || fill.point) this.located.update((now) => Locations.kept({ ...now, ...fill }));
      const sent = this.values();
      await this.jigsaws.update(id, new JigsawSettings(this.settings(this.nameOrFile(), storeWidth)).stored());
      return sent;
    } catch {
      return null; // the picture is saved: only what the AI would have said is missing
    } finally {
      this.analysing.set(false);
    }
  }

  /**
   * The picture is fitted to the size that is chosen, by itself (there is nothing the person has to do): the same for a picture and for a ready jigsaw. The whole picture gets its own size (`JigsawKinds.pictureSize`)
   * and the cut that covers it; a standard size gets the cut that covers its shape (`PictureCrop.covering`), and a cut the person had stays: as it is when the shape is the same, else round the same middle and zoomed in as much.
   */
  private async fit(file: File): Promise<void> {
    // (a picture whose free cut the person made has the shape of that cut: it stays)
    if (this.isPicture() && this.sizeKey() === 'whole' && this.adjusted() && this.cut()) return;
    try {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      bitmap.close();
      const whole = this.sizeKey() === 'whole';
      if (whole) {
        this.size.set(JigsawKinds.pictureSize(width, height));
        this.choice.fitTo(this.size());
      }
      const shape = this.width() / this.height();
      const old = whole ? null : this.cut();
      if (old && Math.abs(this.cutShape() - shape) <= 0.002) return;
      const cut = old
        ? PictureCrop.covering(width, height, shape, { x: old.x + old.w / 2, y: old.y + old.h / 2 }, PictureCrop.covering(width, height, this.cutShape()).w / old.w)
        : PictureCrop.covering(width, height, shape);
      await this.useCut(cut);
    } catch {
      this.file.set(null);
      this.setPreview(null);
      this.error.set(tr('play.picture.couldNotRead', 'Could not read the picture: try again.'));
    }
  }

  /**
   * The crop icon: the cropper opens on the whole picture. For a saved picture that is its original (a picture from before originals were kept has only itself), so what was cut away before can be taken in again.
   * Only for the owner, and only while no round is played (`canChangePicture`).
   */
  async startCrop(): Promise<void> {
    if (!this.canChangePicture()) return;
    this.error.set('');
    let from = this.source;
    const saved = this.original;
    if (saved && !this.replaced()) {
      try {
        const blob = (await this.images.original(saved.id)) ?? (await this.savedBlob(saved));
        from = new File([blob], saved.pictureName ?? '', { type: blob.type });
      } catch {
        this.error.set(tr('play.picture.couldNotRead', 'Could not read the picture: try again.'));
        return;
      }
    }
    if (!from) return;
    this.cropFile.set(from);
    this.cropping.set(true);
  }

  /** The person cut the picture (and may have turned it). A picture takes the shape of its cut; a ready jigsaw keeps its shape. */
  async adjustCut({ rect, picture }: CropChoice): Promise<void> {
    const from = picture ?? this.cropFile();
    if (!from) return;
    this.cropping.set(false);
    this.adjusted.set(true);
    this.file.set(from);
    if (this.isPicture()) {
      this.sizeKey.set('whole');
      this.size.set(JigsawKinds.pictureSize(Math.round(rect.w), Math.round(rect.h)));
      this.choice.fitTo(this.size());
    }
    await this.useCut(rect);
  }

  /** This is the cut: the one the picture got by itself, or the one the person adjusted in the cropper. */
  async useCut(rect: SourceRect): Promise<void> {
    this.cropping.set(false);
    this.cut.set(rect);
    this.cutShape.set(this.width() / this.height());
    const file = this.file();
    if (file) await this.showPreview(file, this.width(), this.height(), rect);
  }

  private async showPreview(file: File, width: number, height: number, cut: SourceRect): Promise<void> {
    try {
      this.setPreview(URL.createObjectURL(await fitPicture(file, width, height, PREVIEW_BYTES, cut)));
    } catch {
      this.setPreview(null);
    }
  }

  private setPreview(address: string | null): void {
    const old = this.preview();
    if (old) URL.revokeObjectURL(old);
    this.preview.set(address);
  }

  /** the name that was typed, else the name of the picture file without its ending (a new picture has it until the AI says one) */
  private nameOrFile(): string {
    return (this.name().trim() || this.pictureName().replace(/\.[^.]*$/, '') || 'Picture').slice(0, JIGSAW_MAX_NAME);
  }

  private pictureName(): string {
    return (this.file()?.name ?? '').trim().slice(0, JIGSAW_MAX_PICTURE_NAME);
  }

  /** the settings as the API takes them: a picture has no grid, store or difficulty of its own, each round has them; a ready jigsaw has them from the choices (the store is added when it is cut) */
  private settings(name: string, storeWidth?: number): JigsawInput {
    const owner = this.users.user();
    const ownerId = this.original?.ownerUid ?? owner?.id;
    // a picture that is changed keeps its picture, size and cut unless a new picture file was chosen (what the rounds share is sent back as it is)
    const fixed = this.original && !this.file() ? this.fixedFields(this.original) : null;
    const cutting = this.isPicture()
      ? { kind: 'picture' as const, gridSize: 0, gridVisible: false }
      : { gridSize: this.choice.gridSize(), gridVisible: false, snapPercent: this.choice.snapPercent(), ...(storeWidth ? { storeWidth } : {}) };
    return {
      name,
      ...(this.original ? { ...(this.original.author ? { author: this.original.author } : {}), ...(ownerId ? { ownerUid: ownerId } : {}) } : owner ? { author: owner.name, ownerUid: owner.id } : {}),
      ...(this.visibility() !== 'everyone' && ownerId ? { visibility: this.visibility() } : {}),
      ...(!this.isPicture() && !this.choice.timed() ? { timed: false } : {}), // timed is what none says
      ...(!this.isPicture() && CutShapes.kept(this.choice.cutShape()) ? { cutShape: this.choice.cutShape() } : {}), // classic is what none says
      ...(this.pictureName() || this.original?.pictureName ? { pictureName: this.pictureName() || this.original?.pictureName } : {}), // kept with the jigsaw as information
      ...(this.description().trim() ? { description: this.description().trim() } : {}),
      language: this.language(),
      ...(this.categories().length ? { categories: this.categories() } : {}),
      ...(JigsawMotives.is(this.motive()) ? { motive: this.motive() as MotiveLevel } : {}),
      ...Locations.kept(this.located()),
      ...(fixed ?? { width: this.width(), height: this.height(), ...cutting, placed: [] }),
      // the difficulty of a ready jigsaw nobody has played is changed without cutting it again
      ...(fixed && !this.isPicture() && !this.played() ? { snapPercent: this.choice.snapPercent() } : {}),
      lineWidth: this.original?.lineWidth ?? JigsawSettings.DEFAULT_LINE_WIDTH,
      lineColor: this.original?.lineColor ?? JigsawSettings.DEFAULT_LINE_COLOR,
      backColor: this.original?.backColor ?? JigsawSettings.DEFAULT_BACK_COLOR,
    };
  }

  /** what a picture that is changed keeps when no new picture file is chosen: its size, its cut and what is placed on it (the API refuses a change of them when rounds have been played) */
  private fixedFields(item: JigsawSpec) {
    return {
      width: item.width,
      height: item.height,
      gridSize: item.gridSize,
      gridVisible: item.gridVisible,
      placed: item.placed,
      ...(JigsawKinds.isPicture(item) ? { kind: 'picture' as const } : {}),
      ...(item.storeWidth ? { storeWidth: item.storeWidth } : {}),
      ...(item.snapPercent !== undefined ? { snapPercent: item.snapPercent } : {}),
      ...(item.cutShape ? { cutShape: item.cutShape } : {}),
    };
  }

  /**
   * Save a picture that is changed: its settings are saved (the whole document, so the picture is read first and sent with what changed); when a new picture file was chosen the picture is kept again and, for a ready jigsaw,
   * it is cut again and the pieces are kept again. Only for the owner, and the picture file only when nobody has played the picture.
   */
  private async saveEdit(): Promise<boolean> {
    const id = this.editId();
    const file = this.file();
    const cut = this.cut();
    if (!id || !this.canSave()) return false;
    const cutting = file && cut && !this.isPicture() ? JigsawCut.cut(this.width(), this.height(), this.choice.gridSize(), Math.random, this.choice.cutShape()) : null;
    if (cutting && 'error' in cutting) {
      this.error.set(reasonText(cutting.error));
      return false;
    }
    this.begin();
    let sent: readonly unknown[] = this.values();
    try {
      await this.jigsaws.update(id, new JigsawSettings(this.settings(this.name().trim(), cutting?.storeWidth)).stored());
      if (file && cut) {
        const picture = await fitPicture(file, this.width(), this.height(), MAX_PICTURE_BYTES, cut);
        await this.keepOriginal(id);
        await this.images.upload(id, picture);
        if (cutting) await this.maker.keepPieces(id, cutting);
        if (this.replaced()) sent = (await this.fillByAi(id, cutting?.storeWidth)) ?? sent;
      }
      void this.texts.saved(id); // translated while the person goes on
      // the form goes on from the picture as it is saved: no new file is waiting any more
      const saved = await this.jigsaws.get(id).catch(() => null);
      if (saved) {
        this.original = saved;
        // (another file or cut chosen while this one was sent waits for the next save)
        if (this.file() === file && this.cut() === cut) {
          this.file.set(null);
          this.cut.set(null);
          this.replaced.set(false);
          this.adjusted.set(false);
        }
      }
      // what was changed while it was sent differs from this, and is saved next
      this.kept.set(NewPicture.savedAs(sent));
      this.savedHere.set(this.filledByAi()); // the note on top is only for what the AI filled in: else a small "Saved" by the buttons says it
      this.savedId.set(id);
      return true;
    } catch (err) {
      this.error.set(refusalText(err, tr('play.picture.couldNotChange', 'Could not save the changes: only the owner can change a picture, and not its picture once games have been played.')));
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  /** Save: the picture is made and kept, and then the AI fills what is empty (`fillByAi`); when it cannot, the name of the picture file stands in for a missing name. */
  async save(): Promise<void> {
    if (this.editId()) return; // a picture that is there saves itself
    const file = this.file();
    const cut = this.cut();
    if (!file || !cut || !this.canSave()) return;
    // a visitor's first picture: the account it will belong to is made now
    if (!this.users.user() && !(await this.users.ensure().catch(() => null))) {
      this.error.set(tr('play.picture.couldNotMake', 'Could not save the picture. Nothing was saved: check the picture and try again.'));
      return;
    }
    // a picture is not cut here (each round cuts it as chosen): only a ready jigsaw is cut into pieces
    const cutting = this.isPicture() ? null : JigsawCut.cut(this.width(), this.height(), this.choice.gridSize(), Math.random, this.choice.cutShape());
    if (cutting && 'error' in cutting) {
      this.error.set(reasonText(cutting.error));
      return;
    }
    this.begin();
    try {
      const picture = await fitPicture(file, this.width(), this.height(), MAX_PICTURE_BYTES, cut);
      const made = await this.maker.createWithPicture(this.settings(this.nameOrFile(), cutting?.storeWidth), picture, this.source ?? file, async (saved) => {
        if (cutting) await this.maker.keepPieces(saved.id, cutting);
      });
      await this.fillByAi(made.id, cutting?.storeWidth);
      void this.texts.saved(made.id); // translated while the person goes on (after the AI, so a name it gave is translated too)
      this.savedId.set(made.id);
      this.listFilter.addPicture(this.categories(), this.located());
    } catch (err) {
      this.error.set(refusalText(err, tr('play.picture.couldNotMake', 'Could not save the picture. Nothing was saved: check the picture and try again.')));
    } finally {
      this.saving.set(false);
    }
  }

  /** The small picture of the chosen file is let go (the page is left). */
  release(): void {
    this.setPreview(null);
  }
}
