import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { FeedWords } from '../../../app/jigsaw/feed-words.service';
import { FeedAdminService } from '../../../app/jigsaw/feed-admin.service';
import { priceText } from '../../../app/payments/price-text';
import { PackageInEdit } from './package-in-edit';

/**
 * **The page of a package** a publisher or an admin writes (`/play/mine/packages/new` and `/play/mine/packages/:id`), the one page for all of it: the way back to the list, the name and price of the package, and **two
 * tabs, 1 About the package and 2 Add pictures** (with how many there are), the open one filled in; **what is under them is the open tab's own component** (a sub route: the form, `PlayPackageAbout`, at the package's address, and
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
  /** the time of the package is past: said on top */
  protected readonly expired = computed(() => this.page.item()?.status(Date.now()) === 'expired');
  protected readonly price = computed(() => {
    const item = this.page.item();
    return item && !item.isFree ? priceText(item.price, item.currency, this.language()) : '';
  });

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
