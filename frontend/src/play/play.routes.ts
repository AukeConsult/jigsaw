import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { JigsawUserService } from '../app/jigsaw/jigsaw-user.service';
import { adminOnlyGuard } from '../app/admin/admin.guard';
import { packageEditorGuard, publisherGuard } from '../app/jigsaw/publisher.guard';
import { verifiedGuard } from '../app/jigsaw/verified.guard';
import { accountMenu, accountSubMenu, infoMenu, pageMenu, jigsawMenu, listMenu, nullMenu, challengeMenu, pictureMenu, roundMenu, mineMenu, packageMenu, packagesMenu, postMenu, pictureRoundsMenu, publishMenu, roundsMenu, ownerMenu } from './helper/menus';
import { PlayMine } from './pages/mine/mine';
import { PlayOwner } from './pages/owner/owner';
import { PlayAccount } from './pages/account/account';
import { PlayAddPicture } from './pages/add-picture/add-picture';
import { PlayMany } from './pages/many/many';
import { PlayPackage } from './pages/package/package';
import { PlayPost } from './pages/post/post';
import { PlayPackages } from './pages/packages/packages';
import { PlayMyPackages } from './pages/my-packages/my-packages';
import { PlayFollowing } from './pages/following/following';
import { PlayPackagePictures } from './pages/package-edit/pictures/package-pictures';
import { PlayPackageEdit } from './pages/package-edit/package-edit';
import { PlayPackageAbout, savedOnTheWay } from './pages/package-edit/package-about';
import { PlayFeedEdit } from './pages/feed/feed-edit';
import { PlayFeedList } from './pages/feed/feed-list';
import { PlayPicture } from './pages/picture/picture';
import { PlayPictureView } from './pages/picture-view/picture-view';
import { PlayList } from './pages/list/list';
import { PlayMyPictures } from './pages/my-pictures/my-pictures';
import { PlayMyRounds } from './pages/my-rounds/my-rounds';
import { PlayRounds } from './pages/rounds/rounds';
import { PlayChallenge } from './pages/challenge/challenge';
import { PlayInfo } from './pages/info/info';
import { PlayPrefs } from './pages/prefs/prefs';
import { PlayRound } from './pages/round/round';
import { PlayJigsaw } from './pages/jigsaw/jigsaw';
import { PlayAccountPrefs } from './pages/account-prefs/account-prefs';
import { PlayMain } from './play-main/play-main';
import { lastPage } from './last-page';
import { sharedFilterGuard } from './shared-filter.guard';
import { HELP_PAGES, helpPage } from './help-pages';

/**
 * The routes of the app, under `/play`: **the main page is the main route, and the pages are its sub routes**, each shown in the one router outlet of the main page: `/play/list` the picture list, `/play/account` the account (who is on, and all that has to
 * do with the account) with `/play/account/preferences` the preferences of the account, `/play/prefs` the picture preferences, `/play/jigsaw/:id` the puzzle of a jigsaw (where a card of a ready jigsaw leads) and `/play/round/:id` the start of a round (where a card of a picture leads), and **`/play/mine` (it goes to the user's pictures) with its sub pages: `/play/mine/addpicture`, `/play/mine/pictures` and `/play/mine/rounds`, which all show the user menu** (`/play` goes to the list). **Every route carries a page and the menu that goes with it** (`data.menu`, see `helper/menus.ts`), and the helper shows that menu
 * inside its button.
 */
export const PLAY_ROUTES: Routes = [
  {
    path: '',
    component: PlayMain,
    title: 'Play',
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'list' }, // /play goes to the list
      { path: 'list', component: PlayList, title: 'Pictures', data: { menu: listMenu, tips: 'list' }, canActivate: [sharedFilterGuard] },
      {
        path: 'account', // the account and its preferences: the preferences' menu has the way back to the account
        data: { menu: accountMenu },
        children: [
          { path: '', pathMatch: 'full', component: PlayAccount, title: 'Account', data: { help: helpPage('account') } },
          { path: 'preferences', component: PlayAccountPrefs, title: 'Preferences', data: { menu: accountSubMenu, help: helpPage('account/preferences') } },
        ],
      },
      { path: 'license', loadComponent: () => import('../app/payments/license/license').then((m) => m.LicensePage), title: 'Full license', data: { menu: accountSubMenu, help: helpPage('license') } }, // the full license of the account: paying for it
      { path: 'pictureview/:id', component: PlayPictureView, title: 'Picture', data: { menu: nullMenu, tips: 'pictureview' } }, // where a posted link to a picture leads: the picture, with no menu
      { path: 'picture/:id', component: PlayPictureView, title: 'Picture', data: { menu: pictureRoundsMenu, help: helpPage('picture'), rounds: true } }, // where a press on a round leads: the picture and its rounds, with a menu
      { path: 'round/:id', component: PlayRound, title: 'Start a game', data: { menu: roundMenu, help: helpPage('round') } }, // where a picture leads: the choice of the pieces and the difficulty
      { path: 'jigsaw/:id', component: PlayJigsaw, title: 'Jigsaw', data: { menu: jigsawMenu, help: helpPage('jigsaw') } },
      {
        path: 'info', // the info about the app: the route is only the frame of its pages, so its menu (every page in it) is the menu of each
        data: { menu: infoMenu },
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'help' }, // /play/info has no page of its own: it is the help
          { path: 'help', component: PlayInfo, title: 'Help', data: { doc: 'help' } }, // the whole guide
          ...HELP_PAGES.map((page) => ({ path: `help/${page}`, component: PlayInfo, title: 'Help', data: { doc: 'help', page } })), // the help of one page of the app
          { matcher: (url) => (url[0]?.path === 'help' ? { consumed: url } : null), redirectTo: '/play/info/help' }, // a name that is none of them: the whole guide
          { path: 'about', component: PlayInfo, title: 'About', data: { doc: 'about' } },
          { path: 'terms', component: PlayInfo, title: 'Terms of use', data: { doc: 'terms' } },
          { path: 'privacy', component: PlayInfo, title: 'Privacy', data: { doc: 'privacy' } },
          { path: 'install', component: PlayInfo, title: 'Install', data: { doc: 'install' } },
        ],
      },
      { path: 'rounds', component: PlayRounds, title: 'Games', data: { menu: roundsMenu, help: helpPage('rounds') } }, // everybody's public rounds
      { path: 'challengeview/:jigsawId/:playId', component: PlayChallenge, title: 'Challenge', data: { menu: nullMenu, help: helpPage('challenge'), outside: true } }, // where a shared challenge link leads: the challenge, with no menu
      { path: 'challenge/:jigsawId/:playId', component: PlayChallenge, title: 'Challenge', data: { menu: challengeMenu, help: helpPage('challenge') } }, // the same page inside the app (Take challenge on a game), with a menu
      { path: 'packages', component: PlayPackages, title: 'All packages', data: { menu: packagesMenu, help: helpPage('packages') } }, // every package there is to get, as tiles
      { path: 'package/:id', component: PlayPackage, title: 'Package', data: { menu: packageMenu, help: helpPage('package') } }, // where a package tile of the home page leads: the package and its pictures
      { path: 'post/:id', component: PlayPost, title: 'Post', data: { menu: postMenu, help: helpPage('post') } }, // where the tile of a post leads: the whole post
      { path: 'prefs', component: PlayPrefs, title: 'Picture preferences', data: { menu: pageMenu, help: helpPage('prefs') } },
      {
        path: 'mine', // the user's own pages: the route is the frame of them (their banner over each), so its menu is the menu of every sub page
        component: PlayMine,
        data: { menu: mineMenu },
        children: [
          { path: '', pathMatch: 'full', redirectTo: () => lastPage('mine') }, // /play/mine has no page of its own: it opens the user's page that was open last, their pictures to begin with
          { path: 'publish', pathMatch: 'full', redirectTo: () => lastPage('publish', inject(JigsawUserService).isAdmin() ? [] : ['info', 'offers']) }, // where Publish leads: the page of the publisher that was open last
          { path: 'addpicture', component: PlayAddPicture, title: 'Add picture', data: { help: helpPage('mine/addpicture') } },
          { path: 'many', component: PlayMany, title: 'Many pictures', canActivate: [publisherGuard], data: { menu: publishMenu, help: helpPage('mine/many') } }, // many pictures at once: for a publisher or an admin
          { path: 'info', component: PlayFeedList, title: 'Blog posts', data: { kind: 'info', menu: publishMenu, help: helpPage('mine/info') }, canActivate: [adminOnlyGuard] }, // the information of the home page, an admin's alone
          { path: 'info/new', component: PlayFeedEdit, title: 'New blog post', data: { kind: 'info', menu: publishMenu, help: helpPage('mine/info/edit') }, canActivate: [adminOnlyGuard] },
          { path: 'info/:id', component: PlayFeedEdit, title: 'Blog post', data: { kind: 'info', menu: publishMenu, help: helpPage('mine/info/edit') }, canActivate: [adminOnlyGuard] },
          { path: 'offers', component: PlayFeedList, title: 'Offers', data: { kind: 'offer', menu: publishMenu, help: helpPage('mine/offers') }, canActivate: [adminOnlyGuard] }, // the offers of the home page, an admin's alone
          { path: 'offers/new', component: PlayFeedEdit, title: 'New offer', data: { kind: 'offer', menu: publishMenu, help: helpPage('mine/offers/edit') }, canActivate: [adminOnlyGuard] },
          { path: 'offers/:id', component: PlayFeedEdit, title: 'Offer', data: { kind: 'offer', menu: publishMenu, help: helpPage('mine/offers/edit') }, canActivate: [adminOnlyGuard] },
          { path: 'packages', component: PlayFeedList, title: 'Packages', data: { kind: 'package', menu: publishMenu, help: helpPage('mine/packages') }, canActivate: [publisherGuard] }, // the packages of the home page a publisher or an admin writes
          // the page of a package: one page with its two tabs, each tab's contents a sub route with a component of its own
          { path: 'packages/new', component: PlayPackageEdit, canActivate: [publisherGuard], children: [{ path: '', component: PlayPackageAbout, title: 'New package', data: { menu: publishMenu, help: helpPage('mine/packages/edit') }, canDeactivate: [savedOnTheWay] }] },
          {
            path: 'packages/:id',
            component: PlayPackageEdit,
            canActivate: [packageEditorGuard],
            children: [
              { path: '', component: PlayPackageAbout, title: 'Package', data: { menu: publishMenu, help: helpPage('mine/packages/edit') }, canDeactivate: [savedOnTheWay] }, // tab 1: the form (saved on the way to tab 2)
              { path: 'pictures', component: PlayPackagePictures, title: 'Pictures of the package', data: { menu: publishMenu, help: helpPage('mine/packages/pictures') } }, // tab 2: its pictures and the upload of more
            ],
          },
          { path: 'picture/:id', component: PlayPicture, title: 'Picture', data: { menu: pictureMenu, help: helpPage('mine/picture') } }, // a picture that is there: the same form as Add picture, and its rounds
          { path: 'pictures', component: PlayMyPictures, title: 'My pictures', data: { help: helpPage('mine/pictures') } },
          { path: 'my-packages', component: PlayMyPackages, title: 'My packages', canActivate: [verifiedGuard], data: { help: helpPage('mine/my-packages') } }, // the packages the user has, and the ones a publisher has made, as tiles
          { path: 'rounds', component: PlayMyRounds, title: 'My games', data: { help: helpPage('mine/rounds') } },
          { path: 'following', component: PlayFollowing, title: 'Following', data: { help: helpPage('mine/following') } }, // the accounts and pictures the user follows
        ],
      },
      // the pages of one account, by its alias: last, so that every page of the app comes before them (no account may take one of their first words as its alias: `JigsawUsers.PAGE_NAMES`)
      { path: ':alias', pathMatch: 'full', redirectTo: ':alias/list' },
      { path: ':alias/list', component: PlayOwner, title: 'Pictures', data: { part: 'list', menu: ownerMenu, help: helpPage('account-page') } },
      { path: ':alias/packages', component: PlayOwner, title: 'Packages', data: { part: 'packages', menu: ownerMenu, help: helpPage('account-page') } },
      { path: ':alias/picturesview/:id', component: PlayPictureView, title: 'Picture', data: { menu: nullMenu, tips: 'pictureview', feed: true } }, // where a picture shared from that account's feed leads
      { path: ':alias/packageview/:id', component: PlayPackage, title: 'Package', data: { menu: packageMenu, help: helpPage('package'), feed: true } }, // where a package shared from that account's feed leads
      { path: ':alias/rounds', component: PlayOwner, title: 'Games', data: { part: 'rounds', menu: ownerMenu, help: helpPage('account-page') } },
    ],
  },
];
