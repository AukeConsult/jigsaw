import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BackLink } from '../../../app/back-link/back-link';
import { PlayFilterChoices } from '../../components/filter-choices/filter-choices';

/**
 * The page of the route `/play/prefs`, the preferences: **a page made of the choices `play-filter-choices` (the shared component `app-jigsaw-filter`, "Filter pictures"), the same that the home page shows as a dropdown under its quick choices**. What is ticked is kept at once on the device and with the user, and is what the picture list is filtered by (`PlayListFilter`).
 * The title is only for a screen reader; **Show home page** is under the choices: it goes to the home page (the list), where the choices are already used (not when nothing matches). Its texts are the scope `jigsawList`, in every language.
 */
@Component({
  selector: 'play-prefs',
  imports: [TranslocoDirective, RouterLink, PlayFilterChoices, BackLink],
  providers: [provideTranslocoScope('jigsawList')],
  host: { class: 'd-block' },
  templateUrl: './prefs.html',
})
export class PlayPrefs {}
