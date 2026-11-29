import { DatePipe, Location, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { AdminClassify } from '../../../app/jigsaw/admin-classify/admin-classify';
import { CategoryTags } from '../../../app/jigsaw/category-tags/category-tags';
import { BoughtService } from '../../../app/jigsaw/bought.service';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { keepShareKey } from '../../../app/jigsaw/share-keys';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { PlaysService } from '../../../app/jigsaw/plays.service';
import { RoundChoice } from '../../../app/jigsaw/round-choice/round-choice';
import { snapLevelOfJigsaw } from '../../../app/jigsaw/snap-level';
import { AuthService } from '../../../app/logons/auth.service';
import { pieceGrid } from '../../../app/models/shared/jigsaw';
import { JigsawKinds } from '../../../app/models/shared/jigsaw-kind';
import { JigsawSpec } from '../../../app/models/shared/jigsaw-settings';
import { BoughtPackages } from '../../../app/models/shared/bought-package';
import { PackageItem } from '../../../app/models/shared/feed-item';
import { PlayChoice } from '../../../app/models/shared/play';
import { PictureRounds } from '../../components/picture-rounds/picture-rounds';
import { HaveAccount } from '../../components/have-account/have-account';
import { SharePicture } from '../../components/share-picture/share-picture';
import { goBack } from '../../go-back';
import { apiError } from '../../../app/core/api-error';
import { tr } from '../../../app/core/i18n';
import { ArrivingPicture } from '../../../app/core/arriving-picture';
import { BackLink } from '../../../app/back-link/back-link';

/**
 * The page of the route `/play/round/:id`, where **a card leads when it is pressed**: what comes before putting it together, with Cancel back to where the person came from. It is also **where a link to a picture leads** (the key of a
 * private one comes after `#`, is kept on the device and taken out of the address), and where a picture is shared from (`play-share-picture`). **Under it are the rounds that have been played of it** (`play-picture-rounds`, also other
 * players', to look at; not for a picture of a package the account has not got).
 * - A **picture** is cut in each round, so this is the start of a round: the player chooses the number of pieces and the difficulty (the component `app-round-choice`), and the round is
 *   started and opened (`/play/jigsaw/:id`). A picture that the player has a round going of goes straight to it.
 * - A **ready jigsaw** (cut already) is looked at first: its picture, what is told about it, and a button that opens the puzzle: Start the round, Continue (a round is going) or Look (it is solved: a jigsaw is not played twice).
 * **The owner of the picture, and an admin, have Edit or delete on top**: the page of the picture (`/play/mine/picture/:id?from=round`), which comes back here.
 * **Anybody may look, and anybody may play.** While no account is chosen the choice and the start are there all the same, and nothing is said about logging on (an account without a name is told that it has none, with the way to log on); **a start by somebody with no account here first asks whether they have one** (`play-have-account`), and No makes the account without a name of this browser (`JigsawUserService.ensure`). A picture of a package the account has not got (and neither owns nor made, and any package picture when nobody plays) has **no choice and no button to start**: only the picture, a line that says so and the way to the package (the server refuses such a round too). For a chosen account that needs a login nobody is signed in with, the picture and what is told about it are shown, and in place of the start the way to log on.
 */
@Component({
  selector: 'play-round',
  imports: [TranslocoDirective, RouterLink, RoundChoice, CategoryTags, DatePipe, NgTemplateOutlet, SharePicture, PictureRounds, ArrivingPicture, HaveAccount, AdminClassify, BackLink],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawPlay'), provideTranslocoScope('jigsawPage'), provideTranslocoScope('jigsawList'), provideTranslocoScope('jigsawLevels')],
  host: { class: 'd-block' },
  templateUrl: './round.html',
})
export class PlayRound implements OnInit {
  private readonly jigsaws = inject(JigsawService);
  private readonly plays = inject(PlaysService);
  private readonly users = inject(JigsawUserService);
  private readonly auth = inject(AuthService);
  private readonly images = inject(JigsawImageService);
  private readonly texts = inject(JigsawWords);
  private readonly bought = inject(BoughtService);
  private readonly feed = inject(FeedService);
  private readonly language = inject(LanguageService).lang;
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly address = inject(ActivatedRoute).snapshot;
  protected readonly id = this.address.paramMap.get('id') ?? '';
  /** nobody has given a name here: a round started here is a visitor's */
  protected readonly visitor = signal(false);
  /** the account that plays has no name yet: the page says so, with the way to log on */
  protected readonly nameless = computed(() => this.users.anonymous());
  /** a private picture of somebody else, opened with its link: a round of it is private */
  protected readonly byLink = computed(() => this.jigsaw()?.visibility === 'owner' && this.jigsaw()?.ownerUid !== this.users.acting()?.id);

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
  protected readonly pieces = computed(() => {
    const j = this.jigsaw();
    if (!j) return 0;
    const grid = pieceGrid(j.width, j.height, j.gridSize);
    return grid.columns * grid.rows;
  });
  protected readonly level = computed(() => (this.jigsaw() ? snapLevelOfJigsaw(this.jigsaw()!) : ''));
  protected readonly jigsaw = signal<JigsawSpec | null>(null);
  /** the name and the description in the reader's language */
  protected readonly words = computed(() => (this.jigsaw() ? this.texts.of(this.jigsaw()!) : null));
  /** the package the picture is in, and its name in the language that is chosen ('' for a picture of no package, or until it is read) */
  private readonly pack = signal<PackageItem | null>(null);
  protected readonly packageName = computed(() => this.pack()?.titleFor(this.language()) ?? '');
  /** the numbers of pieces the player has solved this picture at (not offered again) */
  protected readonly solved = signal<readonly number[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly noPicture = signal(false);
  protected readonly pictureUrl = computed(() => (this.jigsaw() ? this.images.url(this.jigsaw()!) : ''));

  async ngOnInit(): Promise<void> {
    // a link to a private picture: its key is kept for the picture, and taken out of the address (so it is not left to be seen or copied by chance)
    if (keepShareKey(this.id, this.address.fragment)) await this.router.navigate(['/play/round', this.id], { replaceUrl: true });
    await this.read();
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
    // a chosen account that needs a login first, or a picture of a package and no account: they may look
    if (!account && (!nobody || jigsaw.packageId)) return this.state.set(jigsaw.packageId ? 'package' : 'logon');
    const me = this.users.player(); // (null: a visitor who has no account yet)
    const rounds = me ? await this.plays.list(this.id, me).catch(() => []) : [];
    const going = rounds.some((r) => r.status !== 'solved');
    // a picture of a package the account has not got: nothing to start a round with (a round that is there already is not taken away)
    if (!going && account && !(await this.mayStart(jigsaw, account.id))) return this.state.set('package');
    if (!JigsawKinds.isPicture(jigsaw)) {
      this.played.set(going ? 'going' : rounds.length ? 'solved' : 'new');
      return this.state.set('view');
    }
    if (going) return void (await this.router.navigate(['/play/jigsaw', this.id], { replaceUrl: true })); // a round is going: it is gone on with
    this.solved.set(rounds.filter((r) => r.status === 'solved').map((r) => r.total));
    this.state.set('choose');
  }

  /** The same rule as the server's: the account has the package of the picture, owns the picture, or owns the package (to try it out). A picture in no package is for anybody. */
  private async mayStart(jigsaw: JigsawSpec, me: string): Promise<boolean> {
    if (BoughtPackages.mayUse(jigsaw, me, await this.bought.ids(me).catch(() => new Set<string>()))) return true;
    const found = await this.feed.package(jigsaw.packageId!).catch(() => null);
    return BoughtPackages.mayUse(jigsaw, me, new Set(), (found?.item as PackageItem | undefined)?.data.ownerUid);
  }

  /** a puzzle is about to be started by somebody with no account here, and they are asked whether they have one (the choice made waits; null: not asked now) */
  protected readonly asking = signal<{ choice?: PlayChoice } | null>(null);

  /** No, continue: the account without a name is made and the round started. */
  protected async asVisitor(): Promise<void> {
    const waiting = this.asking();
    if (waiting) await this.start(waiting.choice, true);
  }

  /** Yes, I have one: to the account page, and back here when an account with a name plays. */
  protected async toAccount(): Promise<void> {
    await this.router.navigate(['/play/account'], { queryParams: { next: `/play/round/${this.id}` } });
  }

  /** the ready jigsaw is opened: the puzzle starts a round, goes on with the one going, or shows the solved one. A visitor's first round is started here, so that the account is made only when it is asked for. */
  protected async openPuzzle(): Promise<void> {
    if (this.visitor() && this.played() === 'new') return this.start();
    await this.router.navigate(['/play/jigsaw', this.id], { replaceUrl: true });
  }

  /** Cancel */
  protected back(): void {
    goBack(this.location, this.router);
  }

  /** The round is started and opened: of a picture with the number of pieces and the difficulty the player chose. */
  protected async start(choice?: PlayChoice, answered = false): Promise<void> {
    if (this.busy()) return;
    // a short stop before an account is made for somebody who may have one
    if (!answered && this.users.mayBecomeAnonymous()) return this.asking.set({ choice });
    this.asking.set(null);
    this.busy.set(true);
    this.error.set('');
    try {
      const me = await this.users.ensure();
      if (!me) return void this.busy.set(false);
      const round = await this.plays.start(this.id, me, choice);
      await this.router.navigate(['/play/jigsaw', this.id], { queryParams: { round: round.id }, replaceUrl: true }); // a round with no piece moved is not in the lists: the puzzle is told which one to open
    } catch (err) {
      this.error.set(apiError(err) ?? tr('jigsawPage.couldNotStart', 'Could not start a round: try again.'));
      this.busy.set(false);
    }
  }
}
