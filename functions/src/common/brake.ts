// A brake against a flood: how many times something is asked within an hour, by who asks it. Kept in the instance that answers, so it is not exact and not a lock.
import type { Request } from "express";

const HOUR = 60 * 60 * 1000;

/** Counts what is asked of it within an hour, by key. */
export class Brake {
  private readonly counted = new Map<string, number>();
  private since = 0;

  constructor(private readonly now: () => number) {}

  /** Whether this is more than `max` of the key in the hour. */
  over(key: string, max: number): boolean {
    if (this.now() - this.since >= HOUR) {
      this.counted.clear();
      this.since = this.now();
    }
    const count = (this.counted.get(key) ?? 0) + 1;
    this.counted.set(key, count);
    return count > max;
  }
}

/** The address a call comes from as Hosting says it (anybody calling the function itself can write what they like). */
export const addressOf = (req: Request): string => req.get("fastly-client-ip") || req.get("x-forwarded-for")?.split(",")[0].trim() || req.ip || "";
