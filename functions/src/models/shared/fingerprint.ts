/** A short fingerprint of a text (FNV-1a, in hex): to tell that something was made from this very text. Not a secret and not a check against anybody; only "is it still the same words". */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}
