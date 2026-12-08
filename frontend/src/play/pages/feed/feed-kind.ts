import { FeedAdminKind } from '../../../app/jigsaw/feed-admin.service';

/** Where the pages of each kind are, and the icon it has. */
export const FEED_PATHS: Record<FeedAdminKind, string> = { info: '/play/mine/info', offer: '/play/mine/offers', package: '/play/mine/packages' };
export const FEED_ICONS: Record<FeedAdminKind, string> = { info: 'bi-card-text', offer: 'bi-tag', package: 'bi-box-seam' };
