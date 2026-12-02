import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../core/language.service';
import { FeedWords } from '../feed-words.service';
import { JigsawUserService } from '../jigsaw-user.service';
import { PackageNames } from './package-names';

/**
 * **The mark of a picture that is in a package: the box and the package's name, which is a way to the package** (to its pictures, where it is looked after, for a publisher who may change it and has not added it as a buyer; else to the package itself). A small
 * label (on a picture in My pictures) or a button (`button`, on the page of the picture). A name that is not known says just "Package". Where it lies is said by who uses it.
 */
@Component({
  selector: 'app-package-mark',
  imports: [RouterLink, TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-inline-block mw-100' },
  template: `<a *transloco="let t" class="d-block text-truncate text-decoration-none" [class]="button() ? 'btn btn-outline-primary btn-sm' : 'badge text-bg-warning'" [routerLink]="link()" [title]="name() || t('play.feed.packageOne') || 'Package'">
    <i class="bi bi-box-seam me-1" aria-hidden="true"></i>{{ name() || t('play.feed.packageOne') || 'Package' }}
  </a>`,
})
export class PackageMark {
  readonly packageId = input.required<string>();
  readonly button = input(false);

  private readonly names = inject(PackageNames);
  private readonly users = inject(JigsawUserService);
  private readonly language = inject(LanguageService).lang;

  private readonly words = inject(FeedWords);
  protected readonly name = computed(() => {
    const item = this.names.of(this.packageId());
    return item ? this.words.of(item).titleFor(this.language()) : '';
  });
  protected readonly link = computed(() => (this.users.mayPublish() && this.names.editable(this.packageId(), this.users.acting()?.id) ? ['/play/mine/packages', this.packageId(), 'pictures'] : ['/play/package', this.packageId()]));

  constructor() {
    effect(() => {
      const me = this.users.acting()?.id;
      untracked(() => void this.names.read(me));
    });
  }
}
