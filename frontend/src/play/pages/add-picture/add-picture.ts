import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PictureForm } from '../../components/picture-form/picture-form';

/** The page of the route `/play/mine/addpicture`: a new picture. It only frames the form of a picture (`play-picture-form`), the same form as the page of a picture that is there; **when it is saved the person goes on to the puzzle** (in place of this page in the history, so Back does not return to an empty form): of a picture to the page before the puzzle, where the number of pieces is chosen; of a ready jigsaw, whose pieces were chosen here, to the puzzle itself. What the AI filled in is changed on the page of the picture. */
@Component({
  selector: 'play-add-picture',
  imports: [PictureForm],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin page-max"><play-picture-form (saved)="onSaved($event)" /></main>`,
})
export class PlayAddPicture {
  private readonly router = inject(Router);

  protected onSaved({ id, cut }: { id: string; cut: boolean }): void {
    void this.router.navigate([cut ? '/play/jigsaw' : '/play/round', id], { replaceUrl: true });
  }
}
