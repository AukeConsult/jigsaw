import { InjectionToken } from '@angular/core';
import { RoundsScope } from '../../../app/jigsaw/plays.service';

/**
 * Which rounds the component `play-rounds` lists: the page that frames it says (`providers`), so the component has one scope from the start and keeps its own choices under keys of its own. The Rounds page gives `public`, My rounds `mine`
 * (`rounds-and-plays.md`, "Two lists of rounds").
 */
export const ROUNDS_SCOPE = new InjectionToken<RoundsScope>('ROUNDS_SCOPE');

/** The choices of a list that are kept on the device, by scope: the open list, rows or cards and what a card shows, for the rounds and for the challenges. */
export const ROUNDS_KEYS: Record<RoundsScope, { shown: string; view: string; cardInfo: string; challengeView: string; challengeCardInfo: string }> = {
  public: { shown: 'jigsaw.allRoundsTab', view: 'jigsaw.allRoundsView', cardInfo: 'jigsaw.allRoundsCardInfo', challengeView: 'jigsaw.allChallengesView', challengeCardInfo: 'jigsaw.allChallengesCardInfo' },
  mine: { shown: 'jigsaw.myRoundsTab', view: 'jigsaw.roundsView', cardInfo: 'jigsaw.roundsCardInfo', challengeView: 'jigsaw.myChallengesView', challengeCardInfo: 'jigsaw.myChallengesCardInfo' },
};
