import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AccountLimits } from '../../app/models/shared/account-limits';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, tap } from 'rxjs';
import { AdminBanner } from '../../app/jigsaw/admin-banner/admin-banner';
import { CameraCapture } from '../../app/jigsaw/camera-capture/camera-capture';
import { JigsawUserService } from '../../app/jigsaw/jigsaw-user.service';
import { PlayLook } from '../../app/jigsaw/play-look';
import { PartSizeChoice } from '../../app/jigsaw/part-sizes';
import { TileDetails } from '../../app/jigsaw/tile-details';
import { PictureEffects } from '../../app/jigsaw/picture-effects';
import { AuthService } from '../../app/logons/auth.service';
import { PlayMenuItem } from '../helper/menus';
import { rememberPage } from '../last-page';
import { PhotoShot } from '../photo-shot';
import { PlayFrame } from '../play-frame/play-frame';
import { aliasOfRoute, helpOfRoute, menuOfRoute, withAlias, withHelp } from '../play-route';
import { OwnerPages } from '../owner-pages';
import { UserLink } from '../user-link';
import { FullScreen } from '../full-screen';

/**
 * The main page of the app: **one router outlet, for the page that is open, and the frame that lies over it and shows the helper.** Main is what finds out whether a user is logged on (a user is logged on when an account plays) and gives
 * the helper, which is always there in the frame, its menu: the menu that goes with the page that is open (every route carries one), for who is logged on. It finds out as it is shown (`ngOnInit`: the earlier login is restored and
 * the account that played last is read), and gives the menu again whenever the page or the answer changes. Until it knows the helper has no menu and is not shown. It also says the theme of the app and the size of its tiles (`data-table`, `data-tiles`, `data-tile-details`, and `data-picture-effects` when they are off: the account's preferences).
 */
@Component({
  selector: 'play-main',
  imports: [RouterOutlet, PlayFrame, AdminBanner, CameraCapture],
  host: { class: 'd-block', '[attr.data-table]': 'look.table()', '[attr.data-tiles]': 'sizes.tileSize.value()', '[attr.data-tile-details]': 'details.value()', '[attr.data-picture-effects]': "effects.on.value() ? null : 'off'" },
  // **The frame with the menu is beside the box that scrolls, never inside it** (`.play-scroll`): a menu stuck to an edge is drawn outside that box, and Safari on an iPhone does not draw what a box that scrolls holds outside itself.
  // The window with the camera of a computer (Take a photo in the menu) is framed here: in the menu, which is moved about, it would not lie over the whole page.
  template: `<div class="play-scroll"><app-admin-banner /><router-outlet></router-outlet></div>
    <play-frame [menu]="menu()" />
    @if (photo.filming()) {
      <app-camera-capture (taken)="photo.receive($event)" (cancelled)="photo.filming.set(false)" />
    }`,
})
export class PlayMain implements OnInit {
  constructor() {
    inject(FullScreen); // made here, so the way to a puzzle is watched from the start
  }

  protected readonly photo = inject(PhotoShot);
  /** the theme of the app, the account's preference: the stylesheet paints it behind the pages and the menu */
  protected readonly look = inject(PlayLook);
  /** how big the text is and in which letters, said the same way */
  /** how big the picture tiles are */
  protected readonly sizes = inject(PartSizeChoice);
  /** whether the picture tiles tell their details */
  protected readonly details = inject(TileDetails);
  /** whether pictures have their effects */
  protected readonly effects = inject(PictureEffects);
  private readonly auth = inject(AuthService);
  private readonly users = inject(JigsawUserService);
  private readonly router = inject(Router);
  /** what the page of an account has, for its menu */
  private readonly owners = inject(OwnerPages);
  /** whose link the person came in by, for the main menu */
  private readonly link = inject(UserLink);

  /** the menu that goes with the page that is open and the help of that page (its route carries both) */
  private readonly page = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      tap(() => rememberPage(this.router.url)), // a section is opened again where the person was in it
      tap((event) => this.arrived(event.id)),
      map(() => this.openPage()),
    ),
    { initialValue: this.openPage() },
  );

  /** the first page of a visit (navigation 1) on an account's pages: the person came in by its link */
  private arrived(navigation: number): void {
    const alias = aliasOfRoute(this.router);
    if (navigation === 1 && alias) this.link.cameBy(alias);
  }

  private openPage() {
    return { menu: menuOfRoute(this.router), help: helpOfRoute(this.router), alias: aliasOfRoute(this.router) };
  }

  /** main has found out who is logged on */
  private readonly known = signal(false);

  /** the menu of the helper now: none while main finds out, then the menu of the page that is open, for nobody or for the user who plays (it may be none: the helper is not shown) */
  protected readonly menu = computed<readonly PlayMenuItem[] | null>(() => {
    if (!this.known()) return null;
    const items = this.page().menu(this.users.acting(), { levels: this.users.mayOpenLevels(), publish: this.users.mayPublish(), admin: this.users.isAdmin(), packages: AccountLimits.verified(this.users.acting()), owner: this.owners.has(), from: this.link.alias() });
    return items && withHelp(withAlias(items, this.page().alias), this.page().help);
  });

  async ngOnInit(): Promise<void> {
    await this.auth.ready; // the earlier login is restored first (an account that is locked needs it)
    try {
      await this.users.load(); // the account that played last is read
    } finally {
      this.known.set(true);
    }
  }
}
