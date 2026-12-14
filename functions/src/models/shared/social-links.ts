// **The links a person puts on their account** (their pages on social media, or a web site of their own): public, shown as icons in the banner of the account. Only an account with a sign-in has any
// (`JigsawUsers.publicOf`): an open one could be given anybody's address by anybody.

import { REASONS, Reasons } from './reasons';

/** The most links an account has, and the longest one. */
export const SOCIAL_LINKS_MAX = 5;
export const SOCIAL_LINK_MAX = 200;

/** What a link leads to: the name that is said, and its icon (a Bootstrap icon). */
export interface SocialService {
  readonly name: string;
  readonly icon: string;
}

/** The services that are known by their address; any other address is a web site. */
const SERVICES: readonly (SocialService & { readonly hosts: readonly string[] })[] = [
  { name: 'Instagram', icon: 'bi-instagram', hosts: ['instagram.com'] },
  { name: 'Facebook', icon: 'bi-facebook', hosts: ['facebook.com', 'fb.com'] },
  { name: 'YouTube', icon: 'bi-youtube', hosts: ['youtube.com', 'youtu.be'] },
  { name: 'TikTok', icon: 'bi-tiktok', hosts: ['tiktok.com'] },
  { name: 'Pinterest', icon: 'bi-pinterest', hosts: ['pinterest.com', 'pin.it'] },
  { name: 'X', icon: 'bi-twitter-x', hosts: ['x.com', 'twitter.com'] },
];

/** Facebook's addresses of "my own profile", whoever opens them: `/me`, and `profile.php` that names nobody. As a link on an account they would lead every visitor to their own profile. */
function isOwnProfile(url: URL): boolean {
  if (!/(^|\.)(facebook|fb)\.com$/.test(url.hostname)) return false;
  return /^\/me(\/|$)/i.test(url.pathname) || (/^\/profile\.php$/i.test(url.pathname) && !url.searchParams.get('id'));
}

export class SocialLinks {
  /** Where a person finds the address of their own profile: Facebook forwards this to the profile of whoever is logged in there. It is only for opening, never a link of an account. */
  static readonly FACEBOOK_ME = 'https://www.facebook.com/me';

  /**
   * The address as it is kept, from what a person pasted; '' when it can not be one. It is always `https` (`instagram.com/karin` and `http://…` are given it), leads to a name on the web, and has no
   * `name@` in front of the host, which would let an address read as another site's (and would take an e-mail address for a link).
   */
  static address(typed: unknown): string {
    const url = SocialLinks.parsed(typed);
    return url && !isOwnProfile(url) && url.href.length <= SOCIAL_LINK_MAX ? url.href : '';
  }

  /** The web address that was pasted, as `https`; nothing when it is none. */
  private static parsed(typed: unknown): URL | null {
    if (typeof typed !== 'string') return null;
    const text = typed.trim();
    if (!text || /\s/.test(text)) return null;
    const secure = /^https?:\/\//i.test(text) ? text.replace(/^http:/i, 'https:') : /^[a-z][a-z0-9+.-]*:/i.test(text) ? '' : `https://${text}`;
    let url: URL;
    try {
      url = new URL(secure);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return /\.([a-z]{2,}|xn--[a-z0-9-]+)$/.test(url.hostname) ? url : null;
  }

  /** What the address leads to (one that is kept). */
  static service(address: string): SocialService {
    const host = new URL(address).hostname;
    const known = SERVICES.find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
    return known ? { name: known.name, icon: known.icon } : { name: host.replace(/^www\./, ''), icon: 'bi-globe' };
  }

  /** Whether the address is of a web site that is none of the known services: its own icon is shown then, fetched by the service. */
  static isWebSite(address: string): boolean {
    return SocialLinks.service(address).icon === 'bi-globe';
  }

  /** The addresses of a list as they are kept: what can not be one is left out, the same one is there once, and at most `SOCIAL_LINKS_MAX`. */
  static stored(value: unknown): string[] {
    const list = Array.isArray(value) ? value : [];
    return [...new Set(list.map((l) => SocialLinks.address(l)).filter(Boolean))].slice(0, SOCIAL_LINKS_MAX);
  }

  /** The reason a list of links is not allowed, or '' (an empty one takes them away). */
  static error(value: unknown): string {
    if (!Array.isArray(value)) return REASONS.linkNotAllowed;
    const own = value.some((l) => {
      const url = SocialLinks.parsed(l);
      return !!url && isOwnProfile(url);
    });
    if (own) return REASONS.linkIsMe;
    const addresses = value.map((l) => SocialLinks.address(l));
    if (addresses.includes('')) return REASONS.linkNotAllowed;
    return new Set(addresses).size > SOCIAL_LINKS_MAX ? Reasons.say('tooManyLinks', { max: SOCIAL_LINKS_MAX }) : '';
  }
}
