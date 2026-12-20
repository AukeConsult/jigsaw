/**
 * **The reasons a person can meet**: why something was refused, by the service or by a rule of the model that a form asks. They are written in English here, the one place, and the answers of the API are
 * these sentences; the app reads which one it got (`Reasons.read`) and says it in the person's language (`public/i18n/<language>/reasons.json`, under the same key). A sentence that is not here is for a
 * broken request, which the app never sends: the app then only says that it did not work.
 *
 * A new reason a person can meet goes here and into `reasons.json` of every language (`functions/test/reasons.test.ts` fails otherwise). `{{name}}` is a number written into the sentence.
 */
export const REASONS = {
  other: 'That did not work: try again.',
  tryAgain: 'Try again.',
  noJigsaw: 'No such jigsaw.',
  noAccount: 'No such account.',
  noPlay: 'No such play.',
  noChallenge: 'No such challenge.',
  noPackage: 'No such package.',
  needAccount: 'Only an account can do this: choose or make an account first.',
  publisherOnly: 'Only a publisher or an admin can do this.',
  adminOnly: 'Only an admin can do this.',
  dailyPast: 'A day that is past cannot be chosen.',
  dailyPicture: 'The daily picture is a picture on the front page that is in no package.',
  ownerChange: 'Only the owner of a jigsaw can change it.',
  itsOwnerChange: 'Only its owner can change it.',
  itsOwnerDelete: 'Only its owner can delete it.',
  accountDeleteSelf: 'Only the account itself can delete it.',

  privateFull: 'You can have {{max}} pictures: delete one to add another.',
  openPictures: 'An account without a password can have {{max}} uploaded pictures: add a password to it, or delete one.',
  packagesLocked: 'Only an account with a password can add packages: add a password to the account first.',

  jigsawName: 'Give the jigsaw a name.',
  nameLong: 'The name can be at most {{max}} characters.',
  descriptionLong: 'The description can be at most {{max}} characters.',
  unsupported: 'That is not a supported picture (jpeg, png or webp).',
  played: 'This jigsaw has been played: its size, pieces, picture, difficulty and clock can not change.',
  needsGrid: 'The jigsaw needs a grid and room for at least two pieces.',
  tooManyPieces: 'That would be {{pieces}} pieces, and at most {{max}} fit in a jigsaw: use a bigger grid.',
  publicByAdmin: 'Only an admin can put something on the front page: choose Public.',
  frontByAdmin: 'It is on the front page: only an admin can change that.',
  sharedNeedsSignIn: 'Sign in to choose Public: without a sign-in it is private or hidden.',
  privateClass: 'What is private or hidden is class C: choose Public first.',

  alias: 'Choose an alias.',
  aliasLength: 'The alias must be {{min}} to {{max}} characters.',
  aliasTaken: 'That alias is taken: choose another.',
  yourName: 'Give your name.',
  bioLong: 'The text about you can be at most {{max}} characters.',
  linkNotAllowed: 'That is not a web address: paste the whole address of a page.',
  linkIsMe: 'That address leads everyone to their own profile: open it, then copy the address of your profile.',
  tooManyLinks: 'You can add at most {{max}} links.',
  linksNeedSignIn: 'Sign in to add links: an account without a sign-in is open to everybody.',
  jpeg: 'The picture must be a small JPEG.',
  pictureLarge: 'The picture is too large: choose a smaller one.',
  hasPackages: 'This account has packages: delete them first.',
  hasLogins: 'Other logins are verified for this account: take them away first.',
  tooManyLogins: 'An account can have at most {{max}} logins: take one away first.',
  lastAdmin: 'This is the last admin: make another account an admin first.',
  unverifiedLevel: 'An account without a verified login can only be a user: sign in and protect it first.',

  notCode: 'That is not a link code.',
  wrongCode: 'That code is not right, or it has run out: ask for a new one.',
  manyCodes: 'Too many wrong codes: wait a while and ask for a new one.',
  noLoginYet: 'This account has no login yet: verify your login for it directly.',
  otherLogins: 'This account belongs to other logins: sign in with one of them.',
  needsLogin: 'This account needs a login: sign in first.',
  signIn: 'Sign in first.',
  signInAgain: 'Your sign-in is not valid any more: sign in again.',
  notKept: 'Could not keep your account: try again.',
  manyVisitors: 'Too many new visitors just now: try again later.',

  solved: 'You have solved this jigsaw: it cannot be played again.',
  going: 'You have a game of this picture going: finish it or delete it to start another.',
  solvedOver: 'This game is solved: it cannot be played over.',
  notYourRound: 'This game belongs to someone else: you can look at it, but not change it.',
  noClock: 'This game was played without a clock, so it can not be a challenge.',
  notSameCut: 'A challenge is played with the same cut and difficulty: this game is not.',
  challengeMaker: 'This game is in a challenge: who made the challenge chooses who sees it.',
  privateRound: 'A game of a private or hidden picture is private.',
  onlyOwnerRound: 'Only its owner can start a game of a jigsaw only they see: you can go on with the game you have.',
  noNameShare: 'An account without a name shares nothing: make an account first.',
  noLink: 'A hidden picture, a picture of a hidden package and a picture of an account without a name have no link to send.',

  packageNeeded: 'This picture is in a package you do not have: add the package to your pictures first.',
  packagePictures: 'This package still has pictures: delete them first.',
  loginToBuy: 'Only an account with a login can buy the license: log on first.',
  hasLicense: 'This account has the license already.',
  noLimits: 'This account has no limits: it needs no license.',
  payingOff: 'Paying is not available now.',
  paymentProcessing: 'A payment is being processed: wait until it is through.',

  expiresFirst: 'It expires before it is shown from.',
  titleLength: 'A title of 1 to {{max}} letters.',
  infoWords: 'The words of a blog post: 1 to {{max}} letters.',
  postBodyLong: 'The text of a post can be at most {{max}} characters.',
  postLinksChanged: 'The links, images and picture cards of a translation must lead where those of the main text do.',
  postImagesFull: 'A post can have at most {{max}} images: delete one first.',
  offerMark: 'The mark of an offer: 1 to {{max}} letters.',
  offerLeads: 'An offer leads somewhere: a page of the site or a link.',
  httpsLink: 'A link starts with https://.',
  price: 'A price is a whole number of cents, 0 or more.',
  currency: 'A currency is three capital letters, for example EUR.',
} as const;

export type ReasonKey = keyof typeof REASONS;

const NUMBER = /\{\{(\w+)\}\}/g;

/** The sentences with numbers in them, as the expressions that find them again. */
const WITH_NUMBERS = (Object.keys(REASONS) as ReasonKey[])
  .filter((key) => REASONS[key].includes('{{'))
  .map((key) => ({
    key,
    names: [...REASONS[key].matchAll(NUMBER)].map((m) => m[1]),
    expression: new RegExp(`^${REASONS[key].replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(NUMBER, '(\\d+)')}$`),
  }));

export class Reasons {
  /** the sentence of a reason that has numbers, with them written in */
  static say(key: ReasonKey, values: Record<string, number>): string {
    return REASONS[key].replace(NUMBER, (_, name: string) => String(values[name]));
  }

  /** which reason this sentence is, and the numbers in it; nothing for one that is not on the list */
  static read(sentence: string): { key: ReasonKey; values: Record<string, string> } | null {
    const exact = (Object.keys(REASONS) as ReasonKey[]).find((key) => REASONS[key] === sentence);
    if (exact) return { key: exact, values: {} };
    for (const { key, names, expression } of WITH_NUMBERS) {
      const found = expression.exec(sentence);
      if (found) return { key, values: Object.fromEntries(names.map((name, i) => [name, found[i + 1]])) };
    }
    return null;
  }
}
