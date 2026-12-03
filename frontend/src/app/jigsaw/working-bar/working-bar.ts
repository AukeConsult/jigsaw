import { Component, input } from '@angular/core';

/**
 * **A thin line that moves while a list is being read again** (after the heart, the check or any other choice that changes what is listed): it shows that the page is working and fetching. It always keeps its room
 * (invisible when nothing goes on), so the list does not jump. The moving line is `progress-working` in `styles.scss`, the same one the AI uses while it looks at a picture.
 */
@Component({
  selector: 'app-working-bar',
  host: { class: 'd-block' },
  template: `<div class="progress progress-working list-working" [class.invisible]="!active()" aria-hidden="true"><div class="progress-bar"></div></div>`,
})
export class WorkingBar {
  readonly active = input(false);
}
