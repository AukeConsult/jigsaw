import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TtlCache } from '../../frontend/src/app/core/ttl-cache';

const app = (file: string) => readFileSync(join(__dirname, '../../frontend/src/app', file), 'utf8');

// What the home page asked for is kept for a minute, so going back to it from a picture is not another round to the service; a write to the API clears it.
describe('the answers the home page keeps for a minute', () => {
  it('gives an answer back until its time is past, and not after, and forgets all of them when cleared', () => {
    let now = 1_000;
    const cache = new TtlCache<string>(60_000, () => now);
    cache.set('a', 'one');
    now += 59_999;
    expect(cache.get('a')).toBe('one');
    now += 2;
    expect(cache.get('a')).toBeUndefined();
    cache.set('b', 'two');
    cache.clear();
    expect(cache.get('b')).toBeUndefined();
  });

  it('is kept for a minute, under the question and the account that asked, and is cleared by every call that writes', () => {
    const cache = app('jigsaw/home-cache.ts');
    expect(cache).toContain('new TtlCache<unknown>(60_000)');
    const feed = app('jigsaw/feed.service.ts');
    expect(feed).toContain("if (name !== 'page') question = question.set(name, text);"); // the page is not part of the question
    expect(feed).toContain('keepFor(');
    expect(app('jigsaw/home-cache.ts')).toContain('homeCache.clear();'); // a new question drops what was kept
    expect(feed).toContain('`home:${storedUserId() ??');
    expect(feed).toContain('homeCache.set(key, answer, asked)'); // an answer asked for before a write is not kept after it
    expect(feed).toContain('homeCache.generation()');
    const interceptor = app('core/user-header.interceptor.ts');
    expect(interceptor).toContain("req.method !== 'GET'");
    expect(interceptor).toContain('homeCache.clear()');
  });
});
