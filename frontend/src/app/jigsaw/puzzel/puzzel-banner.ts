import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { Challenges } from '../../models/shared/challenge';
import { PlaySpec } from '../../models/shared/play';
import { ChallengeButton } from '../challenge-button/challenge-button';
import { ChallengePlayers } from '../challenge-players/challenge-players';
import { PlaysService } from '../plays.service';
import { PuzzelRound } from './puzzel-round';
import { AccountLink } from '../account-link/account-link';

/**
 * **What is written in the middle of the picture.** On another player's round, which can only be looked at, their name is stamped there and stays. When the round is finished (every piece is in its place) it says so,
 * with the time the round took when it has a clock:
 * - **On one's own timed round of a picture that may be shared, a card with Challenge** and a sentence saying what that is, which stays until it is closed (and is there again when the solved round is opened). The buttons are shown when the finish is saved, so
 *   whoever gets the challenge sees it finished. A round that is in a challenge has **See results** too: the results of the whole challenge, in the card.
 * - **Otherwise** (a round without a clock, another player's round, or nothing hidden to be shared) a note that fades away after a few seconds and takes no clicks; over a stamp it is above it.
 *
 * The time stays in the details of the round. The board puts all of it on the picture (`app-puzzel-board` hands it in; only the card takes clicks, `app-puzzel-banner` in `styles.scss`). It shows what the round
 * (`PuzzelRound`, provided by the page) has.
 */
@Component({
  selector: 'app-puzzel-banner',
  imports: [TranslocoDirective, NgTemplateOutlet, ChallengeButton, ChallengePlayers, AccountLink],
  providers: [provideTranslocoScope('jigsawPlay', 'jigsawPage')],
  template: `
    <ng-container *transloco="let t">
      <ng-template #finished>
        <i class="bi bi-trophy-fill me-2" aria-hidden="true"></i>{{ t('jigsawPlay.finishedTitle') || 'Finished!' }}
        @if (round.item()?.timed !== false) {
          <span class="fw-normal ms-2">{{ t('jigsawPlay.finishedTime', { time: round.clock() }) || 'Time: ' + round.clock() }}</span>
        }
      </ng-template>
      @if (offered(); as play) {
        @if (closedFor() !== play.id) {
          <div class="finished-card card border-success shadow text-center" (pointerdown)="$event.stopPropagation()">
            <div class="card-body p-3">
              <div class="d-flex align-items-center gap-2">
                <div class="flex-grow-1 fw-semibold" role="status"><ng-container *ngTemplateOutlet="finished" /></div>
                <button type="button" class="btn-close" [attr.aria-label]="t('jigsawPlay.finishedClose') || 'Close'" (click)="closedFor.set(play.id)"></button>
              </div>
              <p class="mt-2 mb-0">{{ t('jigsawPlay.finishedChallenge') || 'Send a link to somebody: they play the same puzzle with the same difficulty, against the clock.' }}</p>
              <div class="d-flex flex-wrap justify-content-center align-items-center gap-2 mt-3" [class.invisible]="!saved()">
                <app-challenge-button [jigsawId]="play.jigsawId" [playId]="play.id" />
                @if (play.challengeId) {
                  <button type="button" class="btn btn-heading btn-outline-secondary" [attr.aria-expanded]="!!resultsOf(play)" (click)="toggleResults(play)">
                    <i class="bi bi-list-ol me-1" aria-hidden="true"></i>{{ t('jigsawPlay.finishedResults') || 'See results' }}
                  </button>
                }
              </div>
              @if (failed()) {
                <div class="small text-danger mt-2" role="alert">{{ t('jigsawPlay.finishedResultsFailed') || 'Could not read the results: try again.' }}</div>
              }
              @if (resultsOf(play); as rounds) {
                <app-challenge-players class="finished-results text-start mt-3" [rounds]="rounds" [me]="play.userId" />
              }
            </div>
          </div>
        }
      } @else if (round.solved()) {
        <div class="finished-note alert alert-success rounded-pill shadow fw-semibold text-nowrap mb-0" role="status"><ng-container *ngTemplateOutlet="finished" /></div>
      }
      @if (round.viewOnly()) {
        <div class="player-stamp rounded-3 fw-semibold text-nowrap">
          <i class="bi bi-person-fill me-2" aria-hidden="true"></i><app-account-link [id]="round.play()?.userId" [name]="round.play()?.userName || t('jigsawPage.someone') || 'Someone'" linkClass="text-reset pe-auto" />
        </div>
      }
    </ng-container>
  `,
})
export class PuzzelBanner {
  private readonly plays = inject(PlaysService);
  protected readonly round = inject(PuzzelRound);

  /** the round the card is for: one's own, finished, against the clock, of a picture that may be shared (null: no card) */
  protected readonly offered = computed(() => {
    const play = this.round.play();
    return play && this.round.solved() && !this.round.viewOnly() && !this.round.item()?.noShare && Challenges.timed(this.round.item(), play) ? play : null;
  });
  /** the last moves are in the database */
  protected readonly saved = computed(() => ['idle', 'saved'].includes(this.round.pieceSync.state()));
  /** the round whose card was closed: the whole picture is seen (not kept: it covers the page) */
  protected readonly closedFor = signal('');
  /** the results that are open in the card, and the round they were asked for with */
  private readonly results = signal<{ playId: string; rounds: PlaySpec[] } | null>(null);
  protected readonly failed = signal(false);

  protected resultsOf(play: PlaySpec): PlaySpec[] | null {
    const results = this.results();
    return results?.playId === play.id ? results.rounds : null;
  }

  /** Opens the results of the challenge in the card, read anew each time, or closes them. */
  protected async toggleResults(play: PlaySpec): Promise<void> {
    this.failed.set(false);
    if (this.resultsOf(play)) return this.results.set(null);
    try {
      const { rounds } = await this.plays.challengeOf(play.jigsawId, play.id);
      this.results.set({ playId: play.id, rounds });
    } catch {
      this.failed.set(true);
    }
  }
}
