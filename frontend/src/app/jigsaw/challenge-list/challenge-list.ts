import { Component, input, model, output } from '@angular/core';
import { ChallengeCardView } from '../challenge-card/challenge-card';
import { ChallengeCard } from '../plays.service';
import { TileSizeSwitch } from '../tile-size-switch/tile-size-switch';
import { CardInfo, ViewShape, ViewSwitch } from '../view-switch/view-switch';

/**
 * **A list of challenges**, framed by everybody's rounds (the tab Challenges), made as the list of rounds is (`app-round-list`): on top the switches for rows or cards (and, for cards, only the picture or also what is told about the challenge), then each
 * challenge (`app-challenge-card`). The page reads the challenges (`[challenges]`) and owns and keeps the two choices of the view (`[(view)]`, `[(cardInfo)]`).
 */
@Component({
  selector: 'app-challenge-list',
  imports: [ViewSwitch, ChallengeCardView, TileSizeSwitch],
  host: { class: 'd-block' },
  templateUrl: './challenge-list.html',
})
export class ChallengeList {
  readonly challenges = input.required<ChallengeCard[]>();
  /** the UID of the user who looks: their round is marked (nothing: nobody) */
  readonly me = input<string | null>();
  /** a challenge was pressed: the page shows it where the list is */
  readonly opened = output<{ jigsawId: string; playId: string }>();
  readonly view = model.required<ViewShape>();
  readonly cardInfo = model.required<CardInfo>();
}
