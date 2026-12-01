// The season a date is in, as the theme of that season: whole months, as in the northern half of the earth (winter December to February, spring March to May, summer June to August, autumn September to November).

import type { Table } from './play-look';

const BY_MONTH: readonly Table[] = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];

export const seasonOf = (date: Date): Table => BY_MONTH[date.getMonth()];
