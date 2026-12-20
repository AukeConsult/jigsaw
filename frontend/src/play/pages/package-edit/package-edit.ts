import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { FeedWords } from '../../../app/jigsaw/feed-words.service';
import { FeedAdminService } from '../../../app/jigsaw/feed-admin.service';
import { PackageInEdit } from './package-in-edit';

/**
 * **The page of a package** a publisher or an admin writes (`/play/mine/packages/new` and `/play/mine/packages/:id`), the one page for all of it: the way back to the list, the title of the package (**written there, as the name of a picture is: pressed, it is a field, kept when the cursor leaves it; the form has no title field of its own**) and no price badge (decided 2026-12-20), and **two
 * tabs, Update package settings and Add pictures to this package** (with how many there are), as the small switch of two words used elsewhere (`.segmented`: the open one marked, decided 2026-12-20); **what is under them is the open tab's own component** (a sub route: the form, `PlayPackageAbout`, at the package's address, and
 * the pictures, `PlayPackagePictures`, at `…/pictures`), so the top stays where it is when one changes tab. **The second tab is open also for a new package**: what is typed is saved on the way, so the pictures can come first.
 */
@Component({
  selector: 'play-package-edit',
  imports: [TranslocoDirective, RouterLink, RouterLinkActive, RouterOutlet],
  providers: [provideTranslocoScope('play'), PackageInEdit],
  host: { class: 'd-block' },
  templateUrl: './package-edit.html',
})
export class PlayPackageEdit {
  /** the package (null: a new one) */
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly page = inject(PackageInEdit);
  private readonly service = inject(FeedAdminService);
  private readonly language = inject(LanguageService).lang;
  private readonly words = inject(FeedWords);
  protected readonly missing = signal(false);
  private readonly router = inject(Router);

  protected readonly heading = computed(() => {
    const item = this.page.item();
    return item ? this.words.of(item).titleFor(this.language()) : '';
  });
  /** the title in the top is being written */
  protected readonly editingName = signal(false);
  /** the time of the package is past: said on top */
  protected readonly expired = computed(() => this.page.item()?.status(Date.now()) === 'expired');
  /** the title is pressed: it opens for writing, with the cursor in it */
  protected editName(): void {
    if (!this.page.formOpen()) this.page.title.set(this.page.masterTitle()); // (the form is not open: it does not have the title)
    this.editingName.set(true);
    setTimeout(() => document.getElementById('package-title')?.focus());
  }

  /**
   * The title is written. **On the first tab the form keeps it and saves it by itself** (it is the form's own title); on the pictures tab the top saves it alone (`patchPackage`). A title that is left empty is not taken:
   * the package keeps the one it has. A new package has no package yet: the title is saved with it.
   */
  protected async doneName(): Promise<void> {
    this.editingName.set(false);
    const title = this.page.title().trim();
    const before = this.page.masterTitle();
    if (!title && before) return void this.page.title.set(before);
    this.page.title.set(title);
    if (this.page.formOpen() || !this.id || !title || title === before) return;
    try {
      this.page.keep((await this.service.patchPackage(this.id, { title })).item);
    } catch {
      this.page.title.set(before); // not saved: the title it had stays
    }
  }

  constructor() {
    this.page.arrived = !!this.router.getCurrentNavigation()?.extras.state?.['newPackage'];
    if (this.id) void this.load(this.id);
  }

  private async load(id: string): Promise<void> {
    try {
      this.page.keep((await this.service.get('package', id)).item);
    } catch (err) {
      // not theirs to change: to the page of the package, where it is looked at
      if (err instanceof HttpErrorResponse && err.status === 403) return void this.router.navigate(['/play/package', id], { replaceUrl: true });
      this.missing.set(true);
      return;
    }
    // (the pictures tab says it too, when it reads them)
    void this.service.pictures(id).then((pictures) => this.page.pictureCount.set(pictures.length), () => undefined);
  }
}
