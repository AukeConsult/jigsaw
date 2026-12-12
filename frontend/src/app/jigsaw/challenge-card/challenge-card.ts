import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../core/arriving-picture';
import { Challenges } from '../../models/shared/challenge';
import { JigsawIndex } from '../../models/shared/jigsaw-search';
import { ChallengeButton } from '../challenge-button/challenge-button';
import { ChallengePlayers } from '../challenge-players/challenge-players';
import { JigsawImageService } from '../jigsaw-image.service';
import { JigsawWords } from '../jigsaw-words.service';
import { ChallengeCard } from '../plays.service';
import { CardInfo, ViewShape } from '../view-switch/view-switch';

/**
 * **One challenge, as a row or a card of a list** (the second tab of everybody's rounds, `app-challenge-list`; the same two shapes as `app-round-item`): the picture with its name, **the number of pieces and the difficulty** (what makes the rounds
 * one challenge) and the people who finished it with the time of their round, **the shortest time first** (the server gives them in that order, `Challenges.ranked`; only finished rounds are in a challenge), in the tiny size. A card can show only
 * the picture (`cardInfo`). **A press anywhere on the row or card leads to the challenge page of the round the others were taken from, or of the first round started** (`/play/challenge/:jigsawId/:leadId`, where it is taken; **a plain press does not leave the page: it says `opened`, and the page that frames the list shows the challenge in place** (`play-challenge-view`), while the address stays a real link, for a new tab or a copy); of a picture nothing of which may
 * be shared (`noShare`: the challenge page shows nothing of it) to the picture and its rounds, as a round does. **It has one button, as a game has**: for whoever took part (the round of theirs the server names, `mine`) Send challenge, to share the challenge by their own round, else
 * Take challenge, which opens the challenge as a press on the card does, where it is taken by a press of its own (at the end of a row, under a card, and on a card with only the picture as a pill in the middle of its bottom edge, with the number of pieces and of games played (`Challenges.gamesOf`) on top).
 */
@Component({
  selector: 'app-challenge-card',
  imports: [NgTemplateOutlet, TranslocoDirective, ArrivingPicture, ChallengePlayers, ChallengeButton],
  providers: [provideTranslocoScope('play', 'jigsawPage')],
  host: {
    '[class.list-group-item]': "shape() === 'list'",
    '[class.round-row]': "shape() === 'list'",
    '[class.col]': "shape() === 'cards'",
  },
  templateUrl: './challenge-card.html',
})
export class ChallengeCardView {
  private readonly images = inject(JigsawImageService);
  private readonly router = inject(Router);
  protected readonly texts = inject(JigsawWords);

  readonly challenge = input.required<ChallengeCard>();
  /** the UID of the user who looks: their round is marked */
  readonly me = input<string | null>();
  /** a row of a list, or a card of a grid; and for a card only the picture or also what is told about the challenge */
  readonly shape = input<ViewShape>('list');
  readonly cardInfo = input<CardInfo>('info');

  /** a plain press: the challenge is to be shown where the list is (`jigsawId` and the round it leads to); not said for a picture nothing of which may be shared, which leads to its own page */
  readonly opened = output<{ jigsawId: string; playId: string }>();
  protected readonly noPicture = signal(false);
  protected readonly level = computed(() => JigsawIndex.levelOf(this.challenge().snapPercent));
  protected readonly games = computed(() => Challenges.gamesOf(this.challenge()));

  protected pictureUrl(): string {
    return this.images.thumbUrl(this.challenge().jigsaw);
  }

  /** the address of the card, a plain link (for a new tab, a modified press or a copy of the link); a plain press is `press`'s */
  protected readonly href = computed(() => this.router.serializeUrl(this.router.createUrlTree(this.link())));

  /**
   * A plain press on the card: the challenge is shown where the list is (`opened`), and the address is not followed. **Not with `routerLink` on the same anchor: it navigates on every press whatever is done here.** A picture nothing of which may be shared
   * leads to its own page. A modified press (a new tab) is left to the browser.
   */
  protected press(event: MouseEvent): void {
    const { jigsaw, leadId } = this.challenge();
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (jigsaw.noShare) void this.router.navigate(this.link());
    else this.opened.emit({ jigsawId: jigsaw.id, playId: leadId });
  }

  /** where a press leads: the challenge page, or the picture with its rounds when nothing of it may be shared */
  protected link(): string[] {
    const { jigsaw, leadId } = this.challenge();
    return jigsaw.noShare ? ['/play/picture', jigsaw.id] : ['/play/challenge', jigsaw.id, leadId];
  }
}
