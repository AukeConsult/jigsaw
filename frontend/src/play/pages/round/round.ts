import { Location, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LogonLanding } from '../../../app/logons/logon-landing';
import { LanguageService } from '../../../app/core/language.service';
import { FeedWords } from '../../../app/jigsaw/feed-words.service';
import { AdminClassify } from '../../../app/jigsaw/admin-classify/admin-classify';
import { BoughtService } from '../../../app/jigsaw/bought.service';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { holdsLink, keepShareKey } from '../../../app/jigsaw/share-keys';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { PlaysService } from '../../../app/jigsaw/plays.service';
import { RoundChoice } from '../../../app/jigsaw/round-choice/round-choice';
import { AuthService } from '../../../app/logons/auth.service';
import { JigsawKinds } from '../../../app/models/shared/jigsaw-kind';
import { JigsawSpec } from '../../../app/models/shared/jigsaw-settings';
import { BoughtPackages } from '../../../app/models/shared/bought-package';
import { PackageItem } from '../../../app/models/shared/feed-item';
import { PlayChoice, Plays } from '../../../app/models/shared/play';
import { PictureRounds } from '../../components/picture-rounds/picture-rounds';
import { HaveAccount } from '../../components/have-account/have-account';
import { FollowsService } from '../../../app/jigsaw/follows.service';
import { Follows } from '../../../app/models/shared/follow';
import { goBack } from '../../go-back';
import { tr } from '../../../app/core/i18n';
import { ViewPicture } from '../../components/view-picture/view-picture';
import { refusalText } from '../../../app/core/reason';

/**
 * The page of the route `/play/round/:id`, where **a card leads when it is pressed**: what comes before putting it together, with Cancel back to where the person came from. It is also **where a link to a picture leads** (the key of a
 * private one comes after `#`, is kept on the device and taken out of the address), and where a picture is shared from (Share, stamped on the picture). **Under it are the rounds that have been played of it** (`play-picture-rounds`, also other
 * players', to look at; not for a picture of a package the account has not got).
 * - A **picture** is cut in each round, so this is the start of a round: the player chooses the number of pieces and the difficulty (the component `app-round-choice`), and the round is
 *   started and opened (`/play/jigsaw/:id`). A picture that the player has a round going of goes straight to it.
 * - A **ready jigsaw** (cut already) is looked at first: its picture, what is told about it, and a button that opens the puzzle: Start the round, Continue (a round is going) or Look (it is solved: a jigsaw is not played twice).
 * **The owner of the picture, and an admin, have Edit or delete on top**: the page of the picture (`/play/mine/picture/:id?from=round`), which comes back here.
 * **The name, the picture and the facts about it** (shown or hidden) are the component `play-view-picture`, on top in every version of the page.
 * **Anybody may look, and anybody may play.** While no account is chosen the choice and the start are there all the same, and nothing is said about logging on or a missing name; **a start by somebody with no account here, or with one without a name, first asks whether they have an account** (`play-have-account`, `JigsawUserService.mayHaveAccountElsewhere`, as on the challenge page), and No goes on, with the account without a name of this browser (`JigsawUserService.ensure`). **Started from the feed of an account (`?feed=1`), the picture is followed too** (`followFromFeed`). **Somebody sent away to log in or make an account comes back with `?take=1` and the choice in the address, and the round starts at once** (`startIfSent`, `Plays.choiceQuery`/`choiceFromQuery`); **the daily picture of the home page leads here the same way, also for somebody with no account yet, who is asked first whether they have one**; **until the start is under way a page with `?take=1` shows only a spinner (`sending`), so the choice of pieces and difficulty never flashes up**. A picture of a package the account has not got (and neither owns nor made, and any package picture when nobody plays) has **no choice and no button to start**: only the picture, a line that says so and the way to the package (the server refuses such a round too). For a chosen account that needs a login nobody is signed in with, the picture and what is told about it are shown, and in place of the start the way to log on.
 */
@Component({
  selector: 'play-round',
  imports: [TranslocoDirective, RouterLink, RoundChoice, NgTemplateOutlet, PictureRounds, HaveAccount, AdminClassify, ViewPicture],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawPlay'), provideTranslocoScope('jigsawPage')],
  host: { class: 'd-block' },
  templateUrl: './round.html',
})
export class PlayRound implements OnInit {
  private readonly jigsaws = inject(JigsawService);
  private readonly plays = inject(PlaysService);
  private readonly follows = inject(FollowsService);
  private readonly users = inject(JigsawUserService);
  private readonly auth = inject(AuthService);
  private readonly bought = inject(BoughtService);
  private readonly feed = inject(FeedService);
  private readonly language = inject(LanguageService).lang;
  private readonly router = inject(Router);
  private readonly landing = inject(LogonLanding);
  private readonly location = inject(Location);
  private readonly address = inject(ActivatedRoute).snapshot;
  protected readonly id = this.address.paramMap.get('id') ?? '';
  /** nobody has given a name here: a round started here is a visitor's */
  protected readonly visitor = signal(false);

  /** what the page is: being opened, the choice of a round of a picture, the look at a ready jigsaw, a picture of a package the account has not got, the look of somebody whose account needs a login, or there is no such jigsaw */
  protected readonly state = signal<'opening' | 'choose' | 'view' | 'package' | 'logon' | 'missing'>('opening');
  /** the account has added the package the picture is in (null: not read yet, or no package) */
  private readonly hasPackage = signal<boolean | null>(null);
  /** the owner of the picture, or an admin: they may change it and delete it. Not an admin who has added the package it is in and did not make it: they look as a buyer does (`BoughtPackages.asBuyer`) */
  protected readonly mayChange = computed(() => {
    const me = this.users.acting();
    const jigsaw = this.jigsaw();
    if (!me || !jigsaw) return false;
    if (jigsaw.ownerUid === me.id) return true;
    if (!this.users.isAdmin()) return false;
    if (!jigsaw.packageId) return true;
    const had = this.hasPackage();
    const pack = this.pack();
    return had !== null && !!pack && !BoughtPackages.asBuyer(had, pack.data.ownerUid, me.id); // (nothing is offered until it is known)
  });
  /** how much it has been played, told under the page as a piece of information (null: not read, or not told to this person) */
  protected readonly crowd = signal<{ rounds: number; players: number } | null>(null);
  /** of a ready jigsaw: the player has not played it, has a round going, or has solved it */
  protected readonly played = signal<'new' | 'going' | 'solved'>('new');
  protected readonly jigsaw = signal<JigsawSpec | null>(null);
  /** the package the picture is in, and its name in the language that is chosen ('' for a picture of no package, or until it is read) */
  private readonly pack = signal<PackageItem | null>(null);
  private readonly words = inject(FeedWords);
  protected readonly packageName = computed(() => {
    const pack = this.pack();
    return pack ? this.words.of(pack).titleFor(this.language()) : '';
  });
  /** the numbers of pieces the player has solved this picture at (not offered again) */
  protected readonly solved = signal<readonly number[]>([]);
  protected readonly busy = signal(false);
  /** the page was sent here to start a round at once (`?take=1`: the daily picture, or back from logging in): only a spinner is shown until the start is under way, so the choice does not flash up */
  protected readonly sending = signal(!!this.address.queryParamMap.get('take'));
  protected readonly error = signal('');

  async ngOnInit(): Promise<void> {
    // a link to a private picture: its key is kept for the picture, and taken out of the address (so it is not left to be seen or copied by chance)
    if (keepShareKey(this.id, this.address.fragment)) await this.router.navigate(['/play/round', this.id], { replaceUrl: true });
    await this.read();
    try {
      await this.startIfSent();
    } finally {
      this.sending.set(false); // (the question whether they have an account, a failed start or a page that does not start at once is shown as always)
    }
  }

  /**
   * **Back from logging in or making an account for this round** (`?take=1`, sent by `toAccount`): the round starts at once, with the choice that was made before the person was sent away (it is in the address), so
   * nothing is pressed twice. A picture with no choice in the address, or one that does not fit it, shows the choice as always. A ready jigsaw with a round going is gone on with. Nothing starts without an account that plays.
   */
  private async startIfSent(): Promise<void> {
    const jigsaw = this.jigsaw();
    const acting = !!this.users.acting();
    // nobody plays yet (the daily picture of the home page leads here with its choice in the address): a picture starts all the same, and the start asks first whether they have an account, as every start does
    if (!this.address.queryParamMap.get('take') || !jigsaw || (!acting && this.state() !== 'choose')) return;
    await this.goOn(this.state() === 'choose' ? Plays.choiceFromQuery(jigsaw, Object.fromEntries(this.address.queryParamMap.keys.map((key) => [key, this.address.queryParamMap.get(key)]))) ?? undefined : undefined, acting);
  }

  /** A ready jigsaw that is not solved is opened; a picture starts with the choice that waits, when there is one (`answered`: the question whether they have an account is not asked again). */
  private async goOn(choice?: PlayChoice, answered = true): Promise<void> {
    if (this.state() === 'choose') {
      if (choice) await this.start(choice, answered);
    } else if (this.state() === 'view' && this.played() !== 'solved') {
      await this.openPuzzle(true);
    }
  }

  /** What the page is, for who plays (read again when the player deletes a round of theirs in the list). */
  protected async read(): Promise<void> {
    await this.users.load();
    await this.auth.ready; // a sign-in of an earlier visit is restored first
    const jigsaw = await this.jigsaws.get(this.id).catch(() => null);
    if (!jigsaw) return this.state.set('missing');
    this.jigsaw.set(jigsaw);
    if (jigsaw.packageId) void this.feed.package(jigsaw.packageId).then((found) => this.pack.set((found?.item as PackageItem | undefined) ?? null)); // only its name: the page does not wait for it
    void this.plays.summary(this.id).then((s) => this.crowd.set(s), () => undefined); // only information: the page does not wait for it
    const account = this.users.acting();
    if (jigsaw.packageId && account) void this.bought.ids(account.id).then((ids) => this.hasPackage.set(ids.has(jigsaw.packageId!)), () => undefined);
    const nobody = !account && this.users.mayBecomeAnonymous();
    this.visitor.set(nobody || this.users.anonymous());
    // a chosen account that needs a login first, or a picture of a package and no account (and no link to it): they may look
    const gated = !!jigsaw.packageId && !holdsLink(jigsaw.id);
    if (!account && (!nobody || gated)) return this.state.set(gated ? 'package' : 'logon');
    const me = this.users.player(); // (null: a visitor who has no account yet)
    const rounds = me ? await this.plays.list(this.id, me).catch(() => []) : [];
    const going = rounds.some((r) => r.status !== 'solved');
    // a picture of a package the account has not got (and holds no link to): nothing to start a round with (a round that is there already is not taken away)
    if (!going && account && !(await this.bought.mayStart(jigsaw, account.id))) return this.state.set('package');
    if (!JigsawKinds.isPicture(jigsaw)) {
      this.played.set(going ? 'going' : rounds.length ? 'solved' : 'new');
      return this.state.set('view');
    }
    if (going) {
      await this.followFromFeed();
      return void (await this.router.navigate(['/play/jigsaw', this.id], { replaceUrl: true })); // a round is going: it is gone on with
    }
    this.solved.set(rounds.filter((r) => r.status === 'solved').map((r) => r.total));
    this.state.set('choose');
  }

  /** a puzzle is about to be started by somebody with no account here, or one without a name, and they are asked whether they have an account (the choice made waits; null: not asked now) */
  protected readonly asking = signal<{ choice?: PlayChoice } | null>(null);

  /** The question is answered and somebody plays: the page is read for that account first (they may have a round going already), then what was pressed is done. */
  protected async asVisitor(): Promise<void> {
    const waiting = this.asking();
    if (!waiting) return;
    this.asking.set(null);
    try {
      if (!(await this.users.ensure())) return;
    } catch (err) {
      return this.error.set(refusalText(err, tr('jigsawPage.couldNotStart', 'Could not start a game: try again.')));
    }
    this.state.set('opening'); // (a round that is going is gone to by the reading itself)
    await this.read();
    await this.goOn(waiting.choice);
  }

  /** To the sign-in page, to log in or on creating a sign-in (`signup`, `LogonLanding.toLogin`): and back here when an account with a name plays. */
  protected async toAccount(how: 'login' | 'signup'): Promise<void> {
    // back here the round starts at once, with the choice made so far: it goes with the address
    const choice = this.asking()?.choice;
    const next = `/play/round/${this.id}?${new URLSearchParams({ take: '1', ...(this.fromFeed ? { feed: '1' } : {}), ...(choice ? Plays.choiceQuery(choice) : {}) })}`;
    await this.landing.toLogin(how, { next });
  }

  /** the ready jigsaw is opened: the puzzle starts a round, goes on with the one going, or shows the solved one. A visitor's first round is started here, so that the account is made only when it is asked for. */
  protected async openPuzzle(answered = false): Promise<void> {
    if (this.visitor() && this.played() === 'new') return this.start(undefined, answered);
    if (this.played() !== 'solved') await this.followFromFeed(); // (looking at a solved one is not starting to play it)
    await this.router.navigate(['/play/jigsaw', this.id], { replaceUrl: true });
  }

  /** the page was reached from the feed of an account */
  private readonly fromFeed = !!this.address.queryParamMap.get('feed');

  /** **Starting to play a picture from the feed of an account follows the picture**, so it is on the player's own home page: not one's own, and not one of a package (the service says no to those too). */
  private async followFromFeed(): Promise<void> {
    const jigsaw = this.jigsaw();
    const me = this.users.acting()?.id;
    if (!this.fromFeed || !jigsaw || !me || !Follows.worthFollowing(jigsaw) || jigsaw.ownerUid === me) return;
    await this.follows.set('picture', jigsaw.id, true);
  }

  /** Cancel */
  protected back(): void {
    goBack(this.location, this.router);
  }

  /** The round is started and opened: of a picture with the number of pieces and the difficulty the player chose. */
  protected async start(choice?: PlayChoice, answered = false): Promise<void> {
    if (this.busy()) return;
    // a short stop for somebody who may have an account from before: nothing is said of it until they have pressed
    if (!answered && this.users.mayHaveAccountElsewhere()) return this.asking.set({ choice });
    this.asking.set(null);
    this.busy.set(true);
    this.error.set('');
    try {
      const me = await this.users.ensure();
      if (!me) return void this.busy.set(false);
      const round = await this.plays.start(this.id, me, choice);
      await this.followFromFeed();
      await this.router.navigate(['/play/jigsaw', this.id], { queryParams: { round: round.id }, replaceUrl: true }); // a round with no piece moved is not in the lists: the puzzle is told which one to open
    } catch (err) {
      this.error.set(refusalText(err, tr('jigsawPage.couldNotStart', 'Could not start a game: try again.')));
      this.busy.set(false);
    }
  }
}
