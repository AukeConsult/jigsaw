import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('a window that covers the screen (a picture cut or taken, the map)', () => {
  const styles = readFileSync(resolve(__dirname, '../../frontend/src/styles.scss'), 'utf8').replace(/\r/g, '');
  const rule = /\nbody:has\(\.crop-backdrop, \.location-map-backdrop\) \{\n([\s\S]*?)\n\}\n/.exec(styles)?.[1] ?? '';

  it('has nothing of the app over it', () => {
    expect(rule).toMatch(/\.play-frame \{\n    visibility: hidden;/);
  });

  it('has the whole screen for the box of the page while it is open: an iPhone would cut the window to the box', () => {
    expect(rule).toMatch(/\.play-scroll \{\n    inset: 0;/);
  });
});
