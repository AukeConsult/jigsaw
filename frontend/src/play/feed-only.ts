/** **What the feed of an account can be narrowed to**, by the icons over it, in their order: the heart, the check, the star and the box. It is said in the address (`?show=favorites,solved`), not kept on the device. */
export const FEED_ONLY = ['favorites', 'solved', 'starred', 'packages'] as const;
export type FeedOnly = (typeof FEED_ONLY)[number];

/** What the address asks for (`show`): the words it knows, the others left out. */
export const feedOnly = (show: string | null | undefined): ReadonlySet<FeedOnly> => {
  const said = show?.split(',') ?? [];
  return new Set(FEED_ONLY.filter((word) => said.includes(word)));
};
