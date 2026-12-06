import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { OriginalNotice } from '../../components/original-notice/original-notice';
import { PictureForm } from '../../components/picture-form/picture-form';
import { BackLink } from '../../../app/back-link/back-link';

/** The page of the route `/play/mine/addpicture`: a new picture. It only frames the form of a picture (`play-picture-form`), the same form as the page of a picture that is there; **when the picture is saved the person stays on it**: the page of that picture opens (in place of this page in the history, so Back does not return to an empty form), where what was saved and what the AI filled in is looked over and changed, and Start playing is on top. */
@Component({
  selector: 'play-add-picture',
  imports: [PictureForm, BackLink, OriginalNotice],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin page-max"><app-back-link class="mb-2" /><play-picture-form (saved)="onSaved($event)" /><play-original-notice /></main>`,
})
export class PlayAddPicture {
  private readonly router = inject(Router);

  protected onSaved({ id, ai }: { id: string; ai: boolean }): void {
    void this.router.navigate(['/play/mine/picture', id], { replaceUrl: true, state: { saved: { ai } } });
  }
}
