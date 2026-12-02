import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LinkedUser, LogonAccounts } from '../src/models/shared/logon';

const list: LinkedUser[] = [
  { id: 'a', name: 'Leif Auke', username: 'leif-auke' },
  { id: 'b', name: 'leifauke', username: 'leifauke-2' },
];

describe('the accounts of a sign-in after one is changed', () => {
  it('shows the new alias, name and picture of that account only', () => {
    const next = LogonAccounts.refreshed(list, { id: 'b', name: 'Robin', username: 'robin', pictureAt: 5 });
    expect(next[0]).toBe(list[0]);
    expect(next[1]).toEqual({ id: 'b', name: 'Robin', username: 'robin', pictureAt: 5 });
  });
  it('keeps the level of the account', () => {
    const next = LogonAccounts.refreshed([{ ...list[1], level: 'admin' }], { id: 'b', name: 'Robin', username: 'robin' });
    expect(next[0].level).toBe('admin');
  });
  it('gives the same list when nothing changed or the account is not one of them', () => {
    expect(LogonAccounts.refreshed(list, { id: 'b', name: 'leifauke', username: 'leifauke-2' })).toBe(list);
    expect(LogonAccounts.refreshed(list, { id: 'x', name: 'Other', username: 'other' })).toBe(list);
  });
  it('is applied every time the active account is shown', () => {
    const source = readFileSync(join(__dirname, '../../frontend/src/app/jigsaw/jigsaw-user.service.ts'), 'utf-8').replace(/\r\n/g, '\n');
    expect(source).toMatch(/private show\([^)]*\)[^{]*\{[\s\S]*?auth\.linked\.update\([^;]*LogonAccounts\.refreshed/);
  });
});
