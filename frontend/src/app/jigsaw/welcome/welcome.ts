import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { Home } from '../../home/home';
import { ArrivingPicture } from '../../core/arriving-picture';

/**
 * **Karin's welcome**, the first document of the app's info page: the welcome and the first steps (the last leads to the app's Add picture), under them a short description of how to play
 * and Karin's picture with her note, all on a white frame, with one button in the middle, **Show pictures**, to the home page (the other info pages are in the menu).
 */
@Component({
  selector: 'app-welcome',
  imports: [RouterLink, TranslocoDirective, Home, ArrivingPicture],
  providers: [provideTranslocoScope('jigsawHome', 'play')],
  templateUrl: './welcome.html',
})
export class Welcome {
  /** the person has seen it before (the splash): it welcomes back */
  readonly back = input(false);
  /** it lies on the white frame of a page (the info), so it has none of its own */
  readonly bare = input(false);
}
