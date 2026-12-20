import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The dialogs D1 to D4 of `play-have-account` (docs/guide/users-and-logon.md, "The question every page asks"): one question on each screen (the first has four buttons, the rest at most three), Back everywhere but on the first. The page has no
// tests of its own: these read it.

const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src/play", file), "utf8").replace(/\r\n/g, "\n");
const dialog = "components/have-account/";
/** the number of buttons that go on (the primary ones) in the template of a step */
const buttons = (file: string) => (front(dialog + file).match(/<button[^>]*class="btn btn-/g) ?? []).length;

describe("the dialogs of play-have-account", () => {
  it("D1 is Log on with password, Log on with guest account, Create an account and a fourth that is Continue anonymously or else Cancel (there is no screen between asking which account the person has)", () => {
    const start = front(dialog + "account-start.ts");
    for (const text of ["haveTitle", "haveLogin", "haveGuest", "haveNo", "haveAnonymous", "cancel"]) expect(start, text).toContain(`jigsawNew.${text}`);
    expect(buttons("account-start.ts")).toBe(5); // the fifth is the other way of the fourth: `@if (mayContinue()) { … } @else if (mayCancel()) { … }`
    expect(start).toContain("@else if (mayCancel())");
    expect(front(dialog + "have-account.ts")).not.toContain("play-account-have");
  });

  it("every screen but the first has at most three buttons that go on", () => {
    expect(buttons("account-make.ts")).toBeLessThanOrEqual(3);
    expect(buttons("account-make.ts")).toBe(2);
  });

  it("D1 leads to the sign-in page (Log on with password) or to the list of the guest accounts (D2); D3 to the name (D4) or to the sign-in page on creating one", () => {
    const main = front(dialog + "have-account.ts");
    expect(main).toContain(`(login)="account.emit('login')" (guest)="step.set('guests')" (none)="step.set('make')"`);
    expect(main).toContain(`(guest)="step.set('name')" (login)="account.emit('signup')"`);
    expect(main).toContain(`[mayContinue]="mayContinue()" [mayCancel]="mayCancel()" (anonymous)="continued.emit()" (cancelled)="cancelled.emit()"`);
  });

  it("has Back on every screen but the first, to the screen before", () => {
    const main = front(dialog + "have-account.ts");
    expect(main).toContain("{ start: null, guests: 'start', make: 'start', name: 'make' }");
    expect(main).toContain("play.infoBack");
  });

  it("says that a guest account is open only on the screens of the guest account (D2 and D4)", () => {
    const open = (file: string) => front(dialog + file).includes("jigsawNew.guestOpen");
    expect(open("account-guests.ts")).toBe(true);
    expect(open("account-name.ts")).toBe(true);
    for (const file of ["account-start.ts", "account-make.ts"]) expect(open(file), file).toBe(false);
  });

  it("lists only the open accounts, the last used first, and says when there are none", () => {
    const list = front("components/open-accounts/open-accounts.ts");
    expect(list).toContain("!u.protected");
    expect(list).toContain("JigsawUsers.byLastUsed");
    expect(list).toContain("play.account.noGuests");
  });

  it("makes the guest account with a plain alias first, and asks 'Is that you?' before a new one when an open account has the name", () => {
    const name = front(dialog + "account-name.ts");
    expect(name).toContain("createFromName(name)");
    expect(name).toContain("if (made.takenUsername) made = await this.users.createFromName(name, undefined, true)");
    expect(name).toContain("!u.protected && (JigsawUsers.matches(u, name) || u.username === alias)");
    expect(name).toContain("play.account.sameName");
  });

  it("has no Continue anonymously where an account is needed: the Share list and the notice over My pictures and My rounds", () => {
    expect(front(dialog + "account-start.ts")).toContain("@if (mayContinue())");
    for (const file of ["components/keep-notice/keep-notice.ts", "../app/jigsaw/share-button/share-button.html"]) {
      expect(front(file), file).toContain('<play-have-account');
      expect(front(file), file).toContain('[mayContinue]="false"');
    }
    // Share and Challenge are the one button: once the account is made there, the share follows with no second press
    const share = front("../app/jigsaw/share-button/share-button.ts");
    expect(share).toContain('accountMade()');
    expect(share).toContain("if (!(this.afterAccount() || back) || this.needsAccount() || !this.url()) return;");
    expect(front("../app/jigsaw/challenge-button/challenge-button.ts")).toContain("<app-share-button");
    // the old form of a name and an alias is gone
    expect(front("components/keep-notice/keep-notice.ts")).not.toContain("play-name-account");
  });

  it("sends Logon from the menu to the account page with the page that is open as next, so logging on comes straight back", () => {
    expect(front("helper/menus.ts")).toContain("english: 'Logon', comeBack: true");
    expect(front("helper/helper.html")).toContain('[queryParams]="item.comeBack ? { next: here() } : null"');
    // not from the account page itself (nothing to come back to)
    expect(front("helper/helper.ts")).toContain("ACCOUNT_PAGE.test(url) ? '' : url");
  });

  it("ends the home page menu of somebody who is logged on with neither the person icon nor Sign out (Sign out is on the account page)", () => {
    const menus = front("helper/menus.ts");
    expect(menus).toContain("(!user || user.anonymous ? [LANGUAGE, PERSON] : [])");
    expect(menus).not.toContain("play.account.logout");
    expect(front("helper/helper.html")).not.toContain("signOut");
    expect(front("helper/helper.ts")).not.toContain("signOut");
  });

  it("has the main menu on the pages that browse, without the entry of the page that is open, and no Filter in it (the funnel is on the home page)", () => {
    const menus = front("helper/menus.ts");
    expect(menus).toContain("[BRAND, ...wayToLink(may), ...(user ? [MY_STUFF, ALL_ROUNDS, SEARCH] : [ADD_PICTURE, ALL_ROUNDS, SEARCH])]");
    // whoever came in by an account's link has the way back to it, under its alias (`UserLink`: the first page of the visit)
    expect(menus).toContain("(may.from ? [{ icon: 'bi-person-badge', route: `/play/${may.from}/list`, text: may.from }] : [])");
    expect(front("play-main/play-main.ts")).toContain("if (navigation === 1 && alias) this.link.cameBy(alias);");
    expect(menus).toContain("export const listMenu: PlayMenu = (user, may) => [...mainEntries(user, may), HOME_PREFERENCES, SHARE_APP, INFO, HELP, ...mainTail(user)];");
    expect(menus).toContain("[...TOP, ...mainEntries(user, may).filter((entry) => entry !== BRAND && entry !== leaving), HELP, ...mainTail(user)];"); // no Preferences on any of the pages that browse
    expect(menus).toContain("export const roundsMenu: PlayMenu = browseMenu(ALL_ROUNDS);");
    expect(menus).toContain("export const searchMenu: PlayMenu = browseMenu(SEARCH);"); // the search: the main menu without Search
    // the page of one package: without Preferences
    expect(menus).toContain("export const pictureRoundsMenu: PlayMenu = browseMenu();"); // a picture and its rounds: all of it
    expect(menus).toContain("export const packageMenu: PlayMenu = browseMenu();");
    const routes = front("../play/play.routes.ts");
    expect(routes).toContain("title: 'Games', data: { menu: roundsMenu,");
    expect(routes).toContain("title: 'Package', data: { menu: packageMenu,");
  });

  it("hides in the user menu the entry of the page that is open: Packages, Pictures, Rounds and Add picture (`hideWhenOpen`, which the helper checks against the open address)", () => {
    const menus = front("helper/menus.ts");
    expect(menus).toContain("route: '/play/mine/my-packages', hideWhenOpen: true");
    expect(menus).toContain("route: '/play/mine/pictures', hideWhenOpen: true");
    expect(menus).toContain("route: '/play/mine/rounds', hideWhenOpen: true");
    expect(menus).toContain("route: '/play/mine/addpicture', hideWhenOpen: true");
    expect(front("helper/helper.ts")).toContain("!(item.hideWhenOpen && item.route && this.isOpen(item.route))");
  });

  it("has no Delete my account under the question of somebody who is not signed in", () => {
    expect(front("pages/account/account.html")).toContain("@else if (framed() && users.user(); as mine)");
  });

  it("is the one way every page goes to the sign-in page, both ways to /login", () => {
    for (const file of ["pages/round/round.ts", "components/challenge-view/challenge-view.ts", "components/picture-form/picture-form.ts", "pages/account/account.ts", "components/keep-notice/keep-notice.ts", "../app/jigsaw/share-button/share-button.ts"]) {
      const code = front(file);
      expect(code, file).toContain("this.landing.toLogin(");
      expect(code, file).not.toContain("'/play/account' : '/login'");
      expect(code, file).not.toMatch(/\[how === 'signup' \? '\/login'/);
    }
    const landing = readFileSync(join(__dirname, "../../frontend/src/app/logons/logon-landing.ts"), "utf8");
    expect(landing).toContain("async toLogin(how: 'login' | 'signup'");
    expect(landing).toContain("...(how === 'signup' ? { signup: '1' } : {})");
  });
});
