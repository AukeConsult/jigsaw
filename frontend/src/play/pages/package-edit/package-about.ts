import { Component, OnDestroy, inject, viewChild } from '@angular/core';
import { ActivatedRoute, CanDeactivateFn, RedirectCommand, Router } from '@angular/router';
import { PlayFeedForm } from '../../components/feed-form/feed-form';
import { PackageInEdit } from './package-in-edit';

/**
 * The contents of the first tab of the page of a package: the form of the package (**its title is written in the top of the page, not here**: they share it, `PackageInEdit.title`). What it saves is told to the page, whose top shows it. **Going on to the pictures saves what is typed** (`savedOnTheWay`), so nobody
 * has to press Save before they can add pictures: a new package is made then.
 */
@Component({
  selector: 'play-package-about',
  imports: [PlayFeedForm],
  host: { class: 'd-block' },
  template: `<play-feed-form of="package" [itemId]="id" [(title)]="page.title" (kept)="page.keep($event)" />`,
})
export class PlayPackageAbout implements OnDestroy {
  protected readonly id = inject(ActivatedRoute).parent!.snapshot.paramMap.get('id');
  protected readonly page = inject(PackageInEdit);
  private readonly router = inject(Router);
  private readonly form = viewChild.required(PlayFeedForm);

  constructor() {
    this.page.formOpen.set(true);
  }

  ngOnDestroy(): void {
    this.page.formOpen.set(false);
  }

  /** On the way to the pictures (`url`): the form is saved first. Stays when it cannot be; a new package goes to the pictures of what was just made. */
  async toPictures(url: string): Promise<boolean | RedirectCommand> {
    this.page.moving.set(true);
    const id = await this.form().keep();
    this.page.moving.set(false);
    if (!id) return false;
    const pictures = this.router.createUrlTree(['/play/mine/packages', id, 'pictures']);
    if (url === this.router.serializeUrl(pictures)) return true;
    return new RedirectCommand(pictures, { replaceUrl: true, state: { newPackage: true } });
  }
}

/** Leaving the form for the pictures saves it; leaving any other way is leaving. */
export const savedOnTheWay: CanDeactivateFn<PlayPackageAbout> = (about, _route, _from, next) => (next.url.endsWith('/pictures') ? about.toPictures(next.url) : true);
