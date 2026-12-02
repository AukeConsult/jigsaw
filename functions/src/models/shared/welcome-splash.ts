// When the welcome splash is shown: once every 24 hours on a device (`isDue`), whatever the session.

export class WelcomeSplash {
  /** how long the splash stays away after it has been shown on a device: 24 hours */
  static readonly TTL_MS = 24 * 60 * 60 * 1000;

  /** Whether the splash is shown: it has not been shown on this device (`shownAt` null), or 24 hours have passed since it was. */
  static isDue(shownAt: number | null, now: number): boolean {
    return shownAt === null || now - shownAt >= WelcomeSplash.TTL_MS;
  }
}
