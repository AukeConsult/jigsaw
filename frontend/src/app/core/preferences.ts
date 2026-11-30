/**
 * What the person prefers is kept on this device for good: it is there when the page is opened again, also another day and in another tab (`localStorage`; what is only
 * for the session only is in `session-storage.ts`). Storage can be missing or refuse (a private window, blocked site data): then the choice is only kept while the page is open.
 */

import { WritableSignal, effect, signal } from '@angular/core';

export { isBoolean } from './session-storage';

/** A choice of a page as a signal: it starts as it was left on this device, and every change is kept (rule 12 of `CLAUDE.md`). Made where a component or a service is made (it starts an effect). */
export function preferenceSignal<T>(key: string, fallback: T, valid: (value: unknown) => value is T): WritableSignal<T> {
  const value = signal<T>(readPreference(key, fallback, valid));
  effect(() => writePreference(key, value()));
  return value;
}

/** The value kept under this key, or `fallback` when there is none, it is not what it should be (`valid`), or the storage cannot be read. */
export function readPreference<T>(key: string, fallback: T, valid: (value: unknown) => value is T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Keeps the value under this key on this device. */
export function writePreference(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* the storage cannot be written: the choice is kept while the page is open */
  }
}

/** Takes away what is kept under this key. */
export function forgetPreference(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* no storage: nothing was kept */
  }
}
