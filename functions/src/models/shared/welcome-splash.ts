// When the welcome splash is shown: once in a session, and a session's showing counts for a day (`isDue`).

export class WelcomeSplash {
  /** how long the splash stays away after it has been shown in a session: a day */
  static readonly TTL_MS = 24 * 60 * 60 * 1000;

  /** Whether the splash is shown: it has not been in this session (`shownAt` null), or a day has passed since it was. */
  static isDue(shownAt: number | null, now: number): boolean {
    return shownAt === null || now - shownAt >= WelcomeSplash.TTL_MS;
  }
}
