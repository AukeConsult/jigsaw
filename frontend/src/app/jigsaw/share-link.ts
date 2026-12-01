/** Where an address can be shared to from the app's own list: on a computer, and in a browser that has no share dialog of its own. */
export class ShareLinks {
  /**
   * The links that open each service with the page ready to be posted. Nothing is sent anywhere until the person presses one. **Every one carries the same address** (the link of the preview, `/s/...`), since the card
   * of a post is made from the address alone. **Messenger has no share address for a web page without an app of ours: a phone opens the Messenger app with the link ready; on a computer the link is copied (the page does
   * that when it is pressed) and Messenger opens to paste it into** (`key: 'messenger'`, `copies`). **Google Chat has no share address for a web page either, so it is the same: the link is copied and Chat opens.**
   */
  static services(url: string, title: string, handheld = false): { key: 'facebook' | 'messenger' | 'googlechat' | 'x' | 'whatsapp' | 'email'; icon: string; name: string; href: string; copies?: true }[] {
    const u = encodeURIComponent(url);
    const t = encodeURIComponent(title);
    return [
      { key: 'facebook', icon: 'bi-facebook', name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
      handheld
        ? { key: 'messenger', icon: 'bi-messenger', name: 'Messenger', href: `fb-messenger://share/?link=${u}` }
        : { key: 'messenger', icon: 'bi-messenger', name: 'Messenger', href: 'https://www.messenger.com/', copies: true },
      { key: 'googlechat', icon: 'bi-chat-left-dots', name: 'Google Chat', href: 'https://chat.google.com/', copies: true },
      { key: 'x', icon: 'bi-twitter-x', name: 'X', href: `https://twitter.com/intent/tweet?url=${u}&text=${t}` },
      { key: 'whatsapp', icon: 'bi-whatsapp', name: 'WhatsApp', href: `https://wa.me/?text=${t}%20${u}` },
      { key: 'email', icon: 'bi-envelope', name: 'E-mail', href: `mailto:?subject=${t}&body=${u}` },
    ];
  }
}
