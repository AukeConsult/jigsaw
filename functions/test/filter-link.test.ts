import { describe, expect, it } from 'vitest';
import { JigsawFilter, JigsawFilters } from '../src/models/shared/jigsaw-filter';

const read = (query: string) => JigsawFilters.fromLink(Object.fromEntries(new URLSearchParams(query)));
const chosen = (more: Partial<JigsawFilter>): JigsawFilter => ({ ...JigsawFilters.empty(), ...more });

describe('a link that holds a filter', () => {
  it('gives back what was ticked, a place and a publisher and the star too', () => {
    const filter = chosen({ kinds: ['picture'], categories: ['nature', 'flowers'], locations: ['DE', 'NO/Nord-Norge & øyene'], motives: ['easy'], owners: ['abc123'], starred: true });
    const link = JigsawFilters.linkQuery(filter);
    expect(link).toContain('categories=nature,flowers&locations=DE,NO/Nord-Norge%20%26%20%C3%B8yene');
    expect(read(link)).toEqual(filter);
    expect(JigsawFilters.is(read(link))).toBe(true);
  });

  it('gives back a circle with its name, and with none', () => {
    const named = chosen({ around: { point: { lat: 59.7, lon: 10.2 }, km: 100, name: 'Drammen' } });
    expect(JigsawFilters.linkQuery(named)).toBe('around=59.7,10.2,100&near=Drammen');
    expect(read(JigsawFilters.linkQuery(named))).toEqual(named);
    expect(read('around=59.7,10.2,100')).toEqual(chosen({ around: { point: { lat: 59.7, lon: 10.2 }, km: 100 } }));
  });

  it('holds nothing that is the person\'s own, and takes none from an address', () => {
    const own = chosen({ kinds: ['addedPackage'], favorites: true, solved: true, followed: true, text: 'cat', sizes: ['small'] as never });
    expect(JigsawFilters.linkQuery(own)).toBe('');
    expect(read('favorites=true&solved=true&followed=true&kinds=addedPackage')).toBeNull();
  });

  it('is none when the address says nothing of a filter', () => {
    expect(JigsawFilters.linkQuery(JigsawFilters.empty())).toBe('');
    expect(read('')).toBeNull();
    expect(read('fbclid=abc&page=2')).toBeNull();
    expect(JigsawFilters.fromLink({ categories: ['nature', 'art'] })).toBeNull();
  });

  it('takes what it can of an address that is partly wrong', () => {
    expect(read('categories=nature,nothing,nature&locations=NOPE,NO&around=1,2,3&near=x&starred=yes')).toEqual(chosen({ categories: ['nature'], locations: ['NO'] }));
  });

  it('has a circle or places, never both', () => {
    expect(read('locations=NO&around=59.7,10.2,25')).toEqual(chosen({ around: { point: { lat: 59.7, lon: 10.2 }, km: 25 } }));
  });
});
