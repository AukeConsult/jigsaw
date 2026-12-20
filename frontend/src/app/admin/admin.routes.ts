import { Routes } from '@angular/router';
import { AccountLevels } from './account-levels/account-levels';
import { adminGuard, adminOnlyGuard } from './admin.guard';
import { AdminShell } from './admin-shell';
import { AiUse } from './ai-use/ai-use';
import { DailyAdmin } from './daily/daily-admin';
import { Review } from './review/review';

/**
 * **The admin of the system, `/jigsaw`**: nothing of playing is here (that is the app, `/play`).
 *  - `/jigsaw`: the levels of the accounts (user, publisher, admin), for an admin, and for every account that plays while there is no admin.
 *  - `/jigsaw/ai-use`: what the AI has used for the account, for an admin.
 *  - `/jigsaw/review`: the public pictures and packages, where an admin pauses one.
 *  - `/jigsaw/daily`: the daily picture of the home page: what an admin chooses for a day.
 */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminShell,
    children: [
      { path: '', pathMatch: 'full', component: AccountLevels, title: 'Account levels', canActivate: [adminGuard] },
      { path: 'ai-use', component: AiUse, title: 'AI use', canActivate: [adminOnlyGuard] },
      { path: 'review', component: Review, title: 'Review', canActivate: [adminOnlyGuard] },
      { path: 'daily', component: DailyAdmin, title: 'Daily picture', canActivate: [adminOnlyGuard] },
    ],
  },
];
