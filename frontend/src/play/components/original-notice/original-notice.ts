import { Component } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/**
 * **The notice about what a public picture must be** (`play.originalNotice`, in every language): all public pictures in Karin's jigsaw must be the publisher's own original work, and AI-generated pictures are allowed only when that is clearly
 * stated (by the category AI generated: the terms say so). It is a note under a page (`.page-note`: in the middle, at most half the window wide), small and in the full colour of the text. **It is at the foot of the home page, under the form
 * of a new picture and at the foot of the page of a picture**, where somebody makes one or looks after one. Keep it in step with the terms of use (`jigsaw-terms.md`, section 3).
 */
@Component({
  selector: 'play-original-notice',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<p class="page-note small text-body text-center mt-4 mb-0" *transloco="let t">{{ t('play.originalNotice') || "All public pictures in Karin's jigsaw must be the publisher's own original work. AI-generated pictures are allowed only when this is clearly stated." }}</p>`,
})
export class OriginalNotice {}
