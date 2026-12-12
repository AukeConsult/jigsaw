import { Component, computed, inject, input, model } from '@angular/core';
import { ImageOf, JigsawImageService } from '../jigsaw-image.service';
import { JigsawWords } from '../jigsaw-words.service';
import { UserGame } from '../plays.service';
import { RoundItem } from '../round-item/round-item';
import { TileSizeSwitch } from '../tile-size-switch/tile-size-switch';
import { CardInfo, ViewShape, ViewSwitch } from '../view-switch/view-switch';
import { Challenges } from '../../models/shared/challenge';
import { HomeFeed } from '../../models/shared/home-feed';
import { HomeShake } from '../../models/shared/home-shake';
import { PlaySpec } from '../../models/shared/play';

/**
 * **A list of rounds**, framed by My rounds, by everybody's rounds and, for the rounds of one picture (`onePicture`), under that picture: on top the switches for rows or cards (and, for cards, only the picture or also its info), then each round (`app-round-item`, with the
 * picture and name of its jigsaw; **of one picture, which the page shows already**: the rows have neither, the cards the picture and no name, and there is no choice of a card with only the picture, since they would all look alike). The page reads the rounds (`[(games)]`, kept in step as one is changed or deleted) and owns and keeps the two choices of the view (`[(view)]`, `[(cardInfo)]`).
 */
@Component({
  selector: 'app-round-list',
  imports: [ViewSwitch, RoundItem, TileSizeSwitch],
  host: { class: 'd-block' },
  templateUrl: './round-list.html',
})
export class RoundList {
  private readonly images = inject(JigsawImageService);
  protected readonly texts = inject(JigsawWords);

  readonly games = model.required<UserGame[]>();
  /** the UID of the user who looks: their rounds are their own (nothing: nobody) */
  readonly me = input<string | null>();
  /** who plays each round is said (a list of more than one player's rounds) */
  readonly players = input(false);
  /** the puzzle is told it was opened from everybody's rounds, so its menu has the way back to them */
  readonly from = input<'rounds'>();
  /** all are rounds of one picture, which the page shows */
  readonly onePicture = input(false);
  /** the jigsaw has a clock: the time played is shown */
  readonly timed = input(true);
  readonly view = model.required<ViewShape>();
  /** what a card shows (left out where it is not chosen: `onePicture`) */
  readonly cardInfo = model<CardInfo>('info');

  /** the game is shown with its time: the jigsaw has a clock and the game used it */
  protected timedOf({ play, jigsaw }: UserGame): boolean {
    return this.timed() && !jigsaw.untimed && play.timed !== false;
  }

  /** one seed for each opening of the list */
  private readonly seed = HomeShake.newSeed();
  /** **Take challenge is not on every tile**: of the cards with only the picture that could have it, about one in three do, by chance, the same way the home page puts Play on its pictures (`HomeFeed.playPlaces`: a list that is read further adds some and never moves one) */
  protected readonly takeOffered = computed(() => {
    const takeable = this.games().filter((g) => g.play.userId !== this.me() && Challenges.othersButton(g.play, { noShare: g.jigsaw.noShare, untimed: !this.timedOf(g), packaged: g.jigsaw.packaged }) === 'take');
    return new Set(HomeFeed.playPlaces(takeable.length, this.seed).map((place) => takeable[place].play.id));
  });

  protected pictureUrl(jigsaw: ImageOf): string {
    return this.images.thumbUrl(jigsaw);
  }

  protected changed(play: PlaySpec): void {
    this.games.update((all) => all.map((g) => (g.play.id === play.id ? { ...g, play } : g)));
  }

  protected removed(game: UserGame): void {
    this.games.update((all) => all.filter((g) => g.play.id !== game.play.id));
  }
}
