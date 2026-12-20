import { Component, computed, effect, inject, input, linkedSignal, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../core/i18n';
import { isBoolean, preferenceSignal } from '../../core/preferences';
import { DailyPictures } from '../../models/shared/daily-picture';
import { FEED_TITLE_MAX, FeedItemData } from '../../models/shared/feed-item';
import { JigsawChange, PackageChange } from '../../models/shared/field-change';
import { GRADES, Grade, Grades } from '../../models/shared/grade';
import { JIGSAW_MAX_NAME, JigsawSpec, JigsawVisibilities } from '../../models/shared/jigsaw-settings';
import { CategoryPicker } from '../category-picker/category-picker';
import { LocationPicker } from '../location-picker/location-picker';
import { Located, Locations } from '../../models/shared/location';
import { DailyAdminService, DailyListed } from '../daily-admin.service';
import { FeedAdminService } from '../feed-admin.service';
import { JigsawUserService } from '../jigsaw-user.service';
import { JigsawService } from '../jigsaw.service';
import { JigsawWords } from '../jigsaw-words.service';
import { refusalText } from '../../core/reason';

/**
 * **What an admin does with a public picture or package where it is looked at**: sets its class (A, B or C), and changes its name, categories and location. Each is saved by itself as it is chosen (only that field is
 * written, `PATCH`); there is no Save button. Beside the class is **Front page**: on, it is public; off, owner public (not for a picture of a package,
 * which its package stands for, nor where the page's own form has the choice). **A picture that may be the daily picture (`DailyPictures.mayBeChosen`) also has a row to set it as one**: a day, by default the first from today that has no daily picture yet (the admin may change it; a day that has one is told, and it is replaced), with the preset cut (`DailyPictures.choiceFor`); the days the picture is already chosen for are told, and a link leads to the admin page of the daily pictures (`/jigsaw/daily`, which has Back). Nobody else sees the panel, and nothing is there for what is private or hidden. A page frames it with the one of the two it has, and takes what was saved.
 */
@Component({
  selector: 'app-admin-classify',
  imports: [TranslocoDirective, RouterLink, CategoryPicker, LocationPicker],
  providers: [provideTranslocoScope('userLevels')],
  templateUrl: './admin-classify.html',
  host: { class: 'd-block' },
})
export class AdminClassify {
  private readonly users = inject(JigsawUserService);
  private readonly jigsaws = inject(JigsawService);
  private readonly feed = inject(FeedAdminService);
  private readonly texts = inject(JigsawWords);
  private readonly daily = inject(DailyAdminService);

  readonly picture = input<JigsawSpec | null>(null);
  readonly pack = input<FeedItemData | null>(null);
  /** only the class: where the name and the categories are changed by the page's own form */
  readonly classOnly = input(false);
  /** the picture or the package as it is after a change was saved */
  readonly pictureSaved = output<JigsawSpec>();
  readonly packSaved = output<FeedItemData>();

  protected readonly grades = GRADES;
  protected readonly nameMax = computed(() => (this.picture() ? JIGSAW_MAX_NAME : FEED_TITLE_MAX));
  /** what is shown and changed, of the one there is: the name as it was written (in the base language), not a translation */
  private readonly item = computed(() => {
    const picture = this.picture();
    if (picture) return { id: picture.id, name: picture.name, categories: picture.categories ?? [], located: Locations.kept(picture), grade: picture.grade, visibility: picture.visibility };
    const pack = this.pack();
    if (!pack) return null;
    return { id: pack.id, name: pack.texts.find((t) => t.language === pack.masterLanguage)?.title ?? '', categories: pack.categories ?? [], located: Locations.kept(pack), grade: pack.grade, visibility: pack.visibility };
  });
  protected readonly shown = computed(() => this.users.isAdmin() && !!this.item() && Grades.isPublic(this.item()!));
  protected readonly onFront = linkedSignal(() => JigsawVisibilities.onFrontPage(this.item()?.visibility));
  protected readonly frontOffered = computed(() => !this.classOnly() && !this.picture()?.packageId);
  protected readonly grade = linkedSignal<Grade>(() => (this.item() ? Grades.of(this.item()!) : 'C'));
  protected readonly name = linkedSignal(() => this.item()?.name ?? '');
  protected readonly categories = linkedSignal<string[]>(() => [...(this.item()?.categories ?? [])]);
  protected readonly located = linkedSignal<Located>(() => this.item()?.located ?? {});
  /** whether the name and the categories are open (the class is always there) */
  protected readonly open = preferenceSignal('admin.classifyOpen', false, isBoolean);
  protected readonly error = signal('');
  /** the package was saved, but the AI could not make the other languages */
  protected readonly notTranslated = signal(false);

  /** the day it is (UTC): a daily picture is set for today or later */
  protected readonly today = DailyPictures.dayOf(Date.now());
  /** the days that have a daily picture chosen, from today on (null: not read yet) */
  private readonly days = signal<DailyListed[] | null>(null);
  protected readonly dailyBusy = signal(false);
  /** the picture may be the daily one: on the front page, in no package, and not a ready jigsaw */
  protected readonly dailyOffered = computed(() => {
    const picture = this.picture();
    return this.shown() && !!picture && DailyPictures.mayBeChosen(picture);
  });
  /** the first day from today that has no daily picture yet */
  private readonly nextFree = computed(() => {
    const used = new Set((this.days() ?? []).map((d) => d.entry.date));
    let moment = Date.now();
    while (used.has(DailyPictures.dayOf(moment))) moment += 86_400_000;
    return DailyPictures.dayOf(moment);
  });
  /** the day it will be set for: the first free one until the admin chooses another (and again after a save) */
  protected readonly dailyDate = linkedSignal(() => this.nextFree());
  /** the days this picture is the daily one */
  protected readonly pictureDays = computed(() => (this.days() ?? []).filter((d) => d.entry.jigsawId === this.picture()?.id).map((d) => d.entry.date).join(', '));
  /** the name of the picture another has been chosen for the day that is set (it will be replaced); nothing when the day is free or has this one */
  protected readonly replaces = computed(() => {
    const found = (this.days() ?? []).find((d) => d.entry.date === this.dailyDate());
    return found && found.entry.jigsawId !== this.picture()?.id ? (found.picture ? this.texts.of(found.picture).name : '…') : '';
  });

  constructor() {
    // the days are read once, when a picture that may be the daily one is shown
    effect(() => {
      if (this.dailyOffered() && this.days() === null) void this.readDays();
    });
  }

  private async readDays(): Promise<void> {
    try {
      this.days.set(await this.daily.list());
    } catch {
      this.days.set([]); // (only the suggestion of a day suffers: the service still says no to what does not fit)
    }
  }

  protected async setDaily(): Promise<void> {
    const picture = this.picture();
    const choice = picture && DailyPictures.choiceFor(picture);
    if (!picture || !choice || !this.dailyDate()) return;
    this.dailyBusy.set(true);
    this.error.set('');
    try {
      await this.daily.put({ date: this.dailyDate(), jigsawId: picture.id, ...choice });
      await this.readDays();
    } catch (err) {
      this.error.set(refusalText(err, tr('userLevels.daily.couldNotSave', 'Could not save the choice.')));
    } finally {
      this.dailyBusy.set(false);
    }
  }

  protected setGrade(grade: Grade): void {
    this.grade.set(grade);
    this.save({ grade });
  }

  protected toggleFront(): void {
    this.onFront.set(!this.onFront());
    this.save({ visibility: this.onFront() ? 'everyone' : 'shared' });
  }

  protected setName(field: HTMLInputElement): void {
    const name = field.value.trim();
    // (an empty name is not saved: the field goes back to the one there is)
    if (!name || name === this.name()) return void (field.value = this.name());
    this.name.set(name);
    this.save(this.picture() ? { name } : { title: name });
  }

  protected setCategories(categories: string[]): void {
    this.categories.set(categories);
    this.save({ categories });
  }

  /** all three are written together: an empty one takes its thing away */
  protected setLocated(located: Located): void {
    this.located.set(located);
    this.save({ location: located.location ?? '', place: located.place ?? '', spot: located.spot ?? '', point: located.point ?? null });
  }

  /** the changes are saved one after the other, so that the last one chosen is the one that stays */
  private saving: Promise<unknown> = Promise.resolve();

  private save(change: JigsawChange & PackageChange): void {
    const picture = this.picture();
    const id = this.item()!.id;
    this.error.set('');
    this.notTranslated.set(false);
    this.saving = this.saving.then(async () => {
      try {
        if (picture) {
          const saved = await this.jigsaws.patch(id, change as JigsawChange);
          this.pictureSaved.emit(saved);
          if (change.name !== undefined) void this.texts.saved(id);
        } else {
          const { item, translation } = await this.feed.patchPackage(id, change as PackageChange);
          this.notTranslated.set(translation === 'failed' || translation === 'unavailable');
          this.packSaved.emit(item);
        }
      } catch (err) {
        this.error.set(refusalText(err, tr('userLevels.classify.couldNotSave', 'Could not save: try again.')));
        // back to what is saved
        this.grade.set(Grades.of(this.item()!));
        this.name.set(this.item()!.name);
        this.categories.set([...this.item()!.categories]);
        this.located.set(this.item()!.located);
        this.onFront.set(JigsawVisibilities.onFrontPage(this.item()!.visibility));
      }
    });
  }
}
