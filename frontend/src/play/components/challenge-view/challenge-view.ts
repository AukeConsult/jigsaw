import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LogonLanding } from '../../../app/logons/logon-landing';
import { wakeSound } from '../../../app/board/snap-sound';
import { ArrivingPicture } from '../../../app/core/arriving-picture';
import { tr } from '../../../app/core/i18n';
import { ChallengePlayers } from '../../../app/jigsaw/challenge-players/challenge-players';
import { clockOf } from '../../../app/jigsaw/duration';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { PlaysService } from '../../../app/jigsaw/plays.service';
import { keepChallengeRound } from '../../../app/jigsaw/share-keys';
import { AuthService } from '../../../app/logons/auth.service';
import { Challenges } from '../../../app/models/shared/challenge';
import { JigsawKinds } from '../../../app/models/shared/jigsaw-kind';
import { JigsawIndex } from '../../../app/models/shared/jigsaw-search';
import { JigsawSpec } from '../../../app/models/shared/jigsaw-settings';
import { PlaySpec, Plays } from '../../../app/models/shared/play';
import { HaveAccount } from '../../components/have-account/have-account';
import { PuzzelView } from '../../puzzel-view';
import { refusalText } from '../../../app/core/reason';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';

/**
 * **A challenge, as one component** (the picture and the round it is of are its inputs), framed by two places: the page of the route `/play/challenge/:jigsawId/:playId` (`PlayChallenge`), where the invitation of the Challenge button leads, with no menu, and everybody's rounds (`PlayRounds`), where it opens in place of the lists when a challenge is pressed, with that page's menu and a way back. It shows: **the picture, who challenges, the result of their round** (pieces in place or solved, the time, the number
 * of pieces, the difficulty, the clock) **and Take the challenge**, which **starts the round at once, with the exact cut of theirs (the same pieces and edges, the difficulty, the clock; only where the pieces lie is new) and opens the puzzle: nothing is chosen** (`Plays.startLike`; **the round is public or private as
 * the challenge is**, and under the button it is said when it will be listed). The account is looked to as on the page before the puzzle: somebody with no account here, or with one without a name, is asked after pressing whether they have an account (`play-have-account`), an account that needs a login logs in and comes back, **and whoever was sent away to log in or choose an account comes back with `?take=1`, which takes the challenge at once (no second press)**, and a
 * picture of a package needs no package here (the invitation is the right to play it). **Somebody who has a round of the picture going has that one opened by the button** (nothing new is started). **Under it are the results of the whole challenge, the best time first** (`app-challenge-players`). It says why
 * when it can not be taken: one's own challenge, or a picture solved at that size. **The link is the right to it: whoever holds the id of the round sees the round and its picture and takes the challenge, also when both are private** (the id
 * is kept on the device and sent with the calls about the picture, `keepChallengeRound`). Nothing hidden (`noShare`) is shown, nor a round of an account without a name. **The whole challenge is on it: every finished round of that size and difficulty the person may see, as the results, the best first** (`app-challenge-players`, `GET /jigsaw-challenges/:jigsawId/:playId`; a card of the list shows the top three and leads here).
 */
@Component({
  selector: 'play-challenge-view',
  imports: [RouterLink, TranslocoDirective, ArrivingPicture, HaveAccount, ChallengePlayers, AccountLink],
  providers: [provideTranslocoScope('play', 'jigsawList', 'jigsawPage')],
  host: { class: 'd-block' },
  templateUrl: './challenge-view.html',
})
export class ChallengeView implements OnInit {
  private readonly jigsaws = inject(JigsawService);
  private readonly plays = inject(PlaysService);
  private readonly images = inject(JigsawImageService);
  private readonly users = inject(JigsawUserService);
  private readonly auth = inject(AuthService);
  private readonly view = inject(PuzzelView);
  protected readonly texts = inject(JigsawWords);
  private readonly address = inject(ActivatedRoute).snapshot;
  private readonly router = inject(Router);
  private readonly landing = inject(LogonLanding);
  /**
   * where logging in, or choosing an account, comes back to: this page with `take=1`, which **takes the challenge at once** once an account plays (the person pressed Take the challenge before they were sent
   * away to an account, so they are not asked to press it again)
   */
  protected get comeBack(): string {
    return `/play/${this.outside() ? 'challengeview' : 'challenge'}/${this.jigsawId()}/${this.playId()}?take=1`;
  }

  /** the picture and the round the challenge is of */
  readonly jigsawId = input.required<string>();
  readonly playId = input.required<string>();
  /** framed by the page a shared link leads to (`/play/challengeview`), so that is where one comes back to from an account page */
  readonly outside = input(false);
  /** there is Cancel under the button (inside the app), and the frame says where it goes back to (`cancelled`) */
  readonly canCancel = input(false);
  /** shown in place of everybody's rounds (the address does not say so then) */
  readonly fromRounds = input(false);
  readonly cancelled = output<void>();

  protected readonly state = signal<'reading' | 'shown' | 'gone' | 'failed'>('reading');
  protected readonly jigsaw = signal<JigsawSpec | null>(null);
  protected readonly play = signal<PlaySpec | null>(null);
  /** the rounds the person who looks has of this picture */
  private readonly theirs = signal<readonly PlaySpec[]>([]);
  protected readonly noPicture = signal(false);
  /** the whole challenge: the finished rounds of this size and difficulty the person may see, the best first */
  protected readonly results = signal<readonly PlaySpec[]>([]);
  protected readonly me = computed(() => this.users.player());
  /** the challenge is public */
  private readonly open = signal(false);
  /** taking it makes a round that is listed, which is not chosen, so it is said first (not when a round going is only opened, nor to an account without a name, whose rounds are private) */
  protected readonly saysListed = computed(() => this.open() && !this.going() && !this.users.anonymous());

  protected readonly clock = clockOf;
  protected readonly mine = computed(() => !!this.play() && this.play()!.userId === this.users.player());
  protected readonly timed = computed(() => !!this.play() && Challenges.timed(this.jigsaw(), this.play()!));
  protected readonly level = computed(() => JigsawIndex.levelOf(this.play()?.snapPercent ?? this.jigsaw()?.snapPercent));
  /** what the account asks for before the round can be started: nothing, or a login */
  protected readonly needs = signal<'logon' | null>(null);
  /** somebody with no account here, or with one without a name, has pressed, and is asked whether they have an account */
  protected readonly asking = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** the round of this picture the person has going: the button opens it, and starts no other */
  private readonly going = computed(() => this.theirs().find((r) => r.status !== 'solved'));
  /** why the person can not take the challenge (nothing: they can): the round has no clock, their own, or (with no round going) solved at that size already */
  protected readonly stopped = computed<'untimed' | 'own' | 'solved' | null>(() => {
    const [jigsaw, play] = [this.jigsaw(), this.play()];
    if (!jigsaw || !play) return null;
    if (!this.timed()) return 'untimed';
    if (this.mine()) return 'own';
    return !this.going() && Plays.blockedBy(this.theirs(), JigsawKinds.isPicture(jigsaw) ? play.total : undefined) ? 'solved' : null;
  });

  async ngOnInit(): Promise<void> {
    keepChallengeRound(this.jigsawId(), this.playId()); // before anything of the picture is asked for
    await this.read();
    // back from logging in or choosing an account for this: the round starts now
    if (this.address.queryParamMap.get('take')) await this.takeAtOnce();
  }

  /** The round starts without a press: only for an account that plays and can take it (else the page says why). */
  private async takeAtOnce(): Promise<void> {
    if (this.state() === 'shown' && this.needs() === null && this.users.acting() && !this.stopped()) await this.take(true);
  }

  /** The question is answered and somebody plays: the page is read for that account first (they may have a round of the picture going), then it is taken. */
  protected async answered(): Promise<void> {
    this.asking.set(false);
    try {
      if (!(await this.users.ensure())) return;
    } catch (err) {
      return this.error.set(refusalText(err, tr('jigsawPage.couldNotStart', 'Could not start a game: try again.')));
    }
    await this.read();
    await this.takeAtOnce();
  }

  /** Reads the round and what the person has of the picture (again when a round of theirs was deleted in the list: it may be the challenge itself, or the one the button opened). */
  protected async read(): Promise<void> {
    const [jigsawId, playId] = [this.jigsawId(), this.playId()];
    try {
      await this.users.load(); // who asks is known first: what may be seen depends on it
      await this.auth.ready; // a sign-in of an earlier visit is restored first
      const jigsaw = await this.jigsaws.get(jigsawId);
      const detail = jigsaw && (await this.plays.get(jigsawId, playId).catch((err) => (err?.status === 404 ? null : Promise.reject(err))));
      if (!jigsaw || jigsaw.noShare || !detail) return this.state.set('gone'); // nothing hidden is shown through an invitation, to anybody
      const me = this.users.player();
      this.theirs.set(me ? await this.plays.list(jigsawId, me).catch(() => []) : []);
      const whole = await this.plays.challengeOf(jigsawId, playId).catch(() => null);
      this.results.set(whole?.rounds ?? []);
      this.open.set(whole?.private === false);
      this.needs.set(this.askedOf());
      this.jigsaw.set(jigsaw);
      this.play.set(detail.play);
      this.state.set('shown');
    } catch {
      this.state.set('failed');
    }
  }

  /** as on the page before the puzzle: a chosen account that needs a login logs in first. **A picture of a package needs no package here: the invitation is the right to play it** */
  private askedOf(): 'logon' | null {
    return this.users.acting() || this.users.mayBecomeAnonymous() ? null : 'logon';
  }

  /** Take the challenge: the round is started with the cut of theirs, and the puzzle opens. A round of the picture that is going is opened instead. */
  protected async take(answered = false): Promise<void> {
    const [jigsaw, play] = [this.jigsaw(), this.play()];
    if (!jigsaw || !play || this.busy()) return;
    wakeSound(); // while the press is handled: the jingle comes when the puzzle is there
    // a short stop for somebody who may have an account from before: nothing is said of it until they have pressed
    if (!answered && this.users.mayHaveAccountElsewhere()) return this.asking.set(true);
    this.asking.set(false);
    const going = this.going();
    if (going) return this.openRound(jigsaw.id, going.id);
    this.busy.set(true);
    this.error.set('');
    try {
      const me = await this.users.ensure();
      if (!me) return void this.busy.set(false);
      const round = await this.plays.startLike(jigsaw.id, me, play.id);
      await this.openRound(jigsaw.id, round.id);
    } catch (err) {
      this.error.set(refusalText(err, tr('jigsawPage.couldNotStart', 'Could not start a game: try again.')));
      this.busy.set(false);
    }
  }

  /** the puzzle of the round, welcomed as a challenge taken. The puzzle is told which round: one with no piece moved is not in the lists. */
  private async openRound(jigsawId: string, roundId: string): Promise<void> {
    this.view.takeChallenge();
    const from = this.fromRounds() || this.address.queryParamMap.get('from') === 'rounds' ? { from: 'rounds' } : {}; // the puzzle then has the way back to everybody's rounds
    await this.router.navigate(['/play/jigsaw', jigsawId], { queryParams: { round: roundId, ...from }, replaceUrl: !this.fromRounds() }); // (shown in place of the list: the list stays in the history)
  }

  /** To the sign-in page, to log in or on creating a sign-in (`signup`, `LogonLanding.toLogin`): and back here when an account with a name plays. */
  protected async toAccount(how: 'login' | 'signup'): Promise<void> {
    await this.landing.toLogin(how, { next: this.comeBack });
  }

  protected pictureUrl(jigsaw: JigsawSpec): string {
    return this.images.url(jigsaw);
  }
}
