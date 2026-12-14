import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../core/i18n';
import { isBoolean, preferenceSignal } from '../../core/preferences';
import { FEED_TITLE_MAX, FeedItemData } from '../../models/shared/feed-item';
import { JigsawChange, PackageChange } from '../../models/shared/field-change';
import { GRADES, Grade, Grades } from '../../models/shared/grade';
import { JIGSAW_MAX_NAME, JigsawSpec, JigsawVisibilities } from '../../models/shared/jigsaw-settings';
import { CategoryPicker } from '../category-picker/category-picker';
import { LocationPicker } from '../location-picker/location-picker';
import { Located, Locations } from '../../models/shared/location';
import { FeedAdminService } from '../feed-admin.service';
import { JigsawUserService } from '../jigsaw-user.service';
import { JigsawService } from '../jigsaw.service';
import { JigsawWords } from '../jigsaw-words.service';
import { refusalText } from '../../core/reason';

/**
 * **What an admin does with a public picture or package where it is looked at**: sets its class (A, B or C), and changes its name, categories and location. Each is saved by itself as it is chosen (only that field is
 * written, `PATCH`); there is no Save button. Beside the class is **Front page**: on, it is public; off, owner public (not for a picture of a package,
 * which its package stands for, nor where the page's own form has the choice). Nobody else sees the panel, and nothing is there for what is private or hidden. A page frames it with the one of the two it has, and takes what was saved.
 */
@Component({
  selector: 'app-admin-classify',
  imports: [TranslocoDirective, CategoryPicker, LocationPicker],
  providers: [provideTranslocoScope('userLevels')],
  templateUrl: './admin-classify.html',
  host: { class: 'd-block' },
})
export class AdminClassify {
  private readonly users = inject(JigsawUserService);
  private readonly jigsaws = inject(JigsawService);
  private readonly feed = inject(FeedAdminService);
  private readonly texts = inject(JigsawWords);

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
