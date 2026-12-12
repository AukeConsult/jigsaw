import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { TIP_STEPS, TipTours } from '../src/models';

const frontend = (file: string) => readFileSync(join(__dirname, '../../frontend', file), 'utf8');
const everywhere = () => true;

// The tips: a short tour of each page, one tip at a time, until the person ticks them off on this device.
describe('the tour of a page', () => {
  it('starts with the home button and the menu on a page with a menu, and has only what is on it on a page with none', () => {
    expect(TipTours.steps('list', everywhere).slice(0, 4)).toEqual(['home', 'menu', 'adjust', 'help']);
    expect(TipTours.steps('round', everywhere).slice(0, 3)).toEqual(['home', 'adjust', 'help']); // the tip about the menu is on the home page only
    expect(TipTours.steps('pictureview', everywhere)).toEqual(['startPlaying']);
    expect(TipTours.steps('challenge', everywhere)).toEqual(['home', 'adjust', 'help', 'takeChallenge']); // with a menu inside the app; on `challengeview` the menu's are not on the screen
  });

  it('leaves out a tip whose element is not on the screen, and keeps one that is only words', () => {
    const noMine = (target: string) => target !== 'mine' && target !== 'add';
    expect(TipTours.steps('list', noMine)).toEqual(['home', 'menu', 'adjust', 'help', 'card', 'quick', 'packagesMenu', 'rounds', 'logonIcon']);
    expect(TipTours.steps('jigsaw', () => false)).toEqual(['board']);
  });

  it('knows the first tip of a tour, which the bar waits for', () => {
    expect(TipTours.first('list')).toBe('home');
    expect(TipTours.first('pictureview')).toBe('startPlaying');
    expect(TipTours.first('splash')).toBe('welcome');
    expect(TipTours.first('nothing')).toBeUndefined();
  });

  it('has a tour of words for the welcome splash, and none for a page that is not named', () => {
    expect(TipTours.steps('splash', () => false)).toEqual(['welcome']);
    expect(TipTours.has(undefined)).toBe(false);
    expect(TipTours.has('toString')).toBe(false);
    expect(TipTours.steps('toString', everywhere)).toEqual([]);
  });

  it('goes on and back, and goes round from the last tip to the first (it has no end)', () => {
    const steps = TipTours.steps('round', everywhere);
    expect(TipTours.next(steps, undefined)).toBe(steps[1]);
    expect(TipTours.next(steps, steps[steps.length - 1])).toBe(steps[0]);
    expect(TipTours.next(['welcome'], 'welcome')).toBe('welcome');
    expect(TipTours.previous(steps, steps[0])).toBeUndefined();
    expect(TipTours.previous(steps, steps[2])).toBe(steps[1]);
    expect(TipTours.indexOf(steps, 'board')).toBe(0); // a tip that is not in the tour is the first
  });

  it('is shown on every page until it is ticked off, and not when there is nothing to show', () => {
    expect(TipTours.shown(false, ['home'])).toBe(true);
    expect(TipTours.shown(true, ['home'])).toBe(false);
    expect(TipTours.shown(false, [])).toBe(false);
  });
});

describe('every page has a tour, in every language', () => {
  const pagesOfRoutes = [...frontend('src/play/play.routes.ts').matchAll(/helpPage\('([^']+)'\)/g)].map((m) => m[1]);
  const listed = [...frontend('src/play/help-pages.ts').matchAll(/^ {2}'([^']+)',$/gm)].map((m) => m[1]);

  it('has a tour for every page that has a help page', () => {
    expect(listed.length).toBeGreaterThan(20);
    for (const page of [...new Set([...pagesOfRoutes, ...listed])]) expect(TipTours.has(page), page).toBe(true);
    for (const page of ['list', 'info', 'pictureview', 'splash']) expect(TipTours.has(page), page).toBe(true);
  });

  it('has every tour built of tips that exist, and no tour without a tip', () => {
    for (const page of TipTours.PAGES) {
      const steps = TipTours.steps(page, everywhere);
      expect(steps.length, page).toBeGreaterThan(0);
      for (const id of steps) expect(TIP_STEPS[id], `${page}: ${id}`).toBeDefined();
    }
  });

  it('has the words of every tip in every language (English is the fallback in the model, and the same as en)', () => {
    const base = join(__dirname, '../../frontend/public/i18n');
    for (const lang of readdirSync(base)) {
      const tips = (JSON.parse(readFileSync(join(base, lang, 'play.json'), 'utf8')) as { tips?: Record<string, string> }).tips ?? {};
      for (const id of TipTours.IDS) expect(tips[id], `${lang}: ${id}`).toBeTruthy();
    }
    const en = (JSON.parse(readFileSync(join(base, 'en/play.json'), 'utf8')) as { tips: Record<string, string> }).tips;
    for (const id of TipTours.IDS) expect(en[id]).toBe(TIP_STEPS[id].english);
  });

  it('keeps the tips on the device under one key and never with the account', () => {
    const service = frontend('src/play/tips.ts');
    expect(service).toContain("'play.tipsOff'");
    expect(service).not.toContain('keep(');
    expect(service).not.toContain('Session('); // closing or finishing a tour hides nothing: only the tick does
  });
});
