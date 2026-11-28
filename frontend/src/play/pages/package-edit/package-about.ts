import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PlayFeedForm } from '../../components/feed-form/feed-form';
import { PackageInEdit } from './package-in-edit';

/** The contents of the first tab of the page of a package: the form of the package. What it saves is told to the page, whose top shows it. */
@Component({
  selector: 'play-package-about',
  imports: [PlayFeedForm],
  host: { class: 'd-block' },
  template: `<play-feed-form of="package" [itemId]="id" (kept)="page.keep($event)" />`,
})
export class PlayPackageAbout {
  protected readonly id = inject(ActivatedRoute).parent!.snapshot.paramMap.get('id');
  protected readonly page = inject(PackageInEdit);
}
