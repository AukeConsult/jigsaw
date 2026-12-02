import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../core/arriving-picture';
import { JigsawIndex } from '../../models/shared/jigsaw-search';
import { clockOf } from '../duration';
import { JigsawImageService } from '../jigsaw-image.service';
import { JigsawWords } from '../jigsaw-words.service';
import { ChallengeCard } from '../plays.service';
import { CardInfo, ViewShape } from '../view-switch/view-switch';

/**
 * **One challenge, as a row or a card of a list** (the second tab of everybody's rounds, `app-challenge-list`; the same two shapes as `app-round-item`): the picture with its name, **the number of pieces and the difficulty** (what makes the rounds
 * one challenge) and the people who finished it with the time of their round, **the shortest time first** (the server gives them in that order, `Challenges.ranked`; only finished rounds are in a challenge), in the tiny size. A card can show only
 * the picture (`cardInfo`). **A press anywhere on the row or card leads to the challenge page of the round the others were taken from, or of the first round started** (`/play/challenge/:jigsawId/:leadId`, where it is taken); of a picture nothing of which may
 * be shared (`noShare`: the challenge page shows nothing of it) to the picture and its rounds, as a round does.
 */
@Component({
  selector: 'app-challenge-card',
  imports: [NgTemplateOutlet, RouterLink, TranslocoDirective, ArrivingPicture],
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
  protected readonly texts = inject(JigsawWords);

  readonly challenge = input.required<ChallengeCard>();
  /** the UID of the user who looks: their round is marked */
  readonly me = input<string | null>();
  /** a row of a list, or a card of a grid; and for a card only the picture or also what is told about the challenge */
  readonly shape = input<ViewShape>('list');
  readonly cardInfo = input<CardInfo>('info');

  protected readonly noPicture = signal(false);
  protected readonly clock = clockOf;
  protected readonly level = computed(() => JigsawIndex.levelOf(this.challenge().snapPercent));

  protected pictureUrl(): string {
    return this.images.thumbUrl(this.challenge().jigsaw);
  }

  /** where a press leads: the challenge page, or the picture with its rounds when nothing of it may be shared */
  protected link(): string[] {
    const { jigsaw, leadId } = this.challenge();
    return jigsaw.noShare ? ['/play/picture', jigsaw.id] : ['/play/challenge', jigsaw.id, leadId];
  }
}
