// **Google's own account sheet** (Google Identity Services, "One Tap"): the sheet the browser shows with the Google accounts it is signed in to, so the person taps one. It needs no sign-in page and no window of
// its own, which is why it works where those fail: **in an installed app** the sign-in page of Firebase is part of the app, the Google step runs in another window, and the way back lands in one that has lost what it
// saved ("missing initial state"). What it gives is Google's ID token, which signs Firebase in (`signInWithCredential`).

interface Moment {
  isNotDisplayed?(): boolean;
  getNotDisplayedReason?(): string;
  isSkippedMoment?(): boolean;
  getSkippedReason?(): string;
}

interface Gsi {
  accounts: {
    id: {
      initialize(config: { client_id: string; callback: (response: { credential?: string }) => void; use_fedcm_for_prompt?: boolean; cancel_on_tap_outside?: boolean; itp_support?: boolean }): void;
      prompt(listener?: (moment: Moment) => void): void;
    };
  };
}

/** The sheet cannot be shown here (the script is blocked, Google does not know this address, the browser has no account or the person closed it before): the sign-in cannot go on here: the page says why. */
export class SheetUnavailable extends Error {
  readonly code = 'sheet-unavailable';
  constructor(readonly reason: string) {
    super(`Google's account sheet is not available: ${reason}`);
  }
}

/** The person closed the sheet: not an error to show (the same code the phone's own picker gives). */
export class SheetClosed extends Error {
  readonly code = 'SIGN_IN_CANCELED';
  constructor() {
    super('The sign-in was cancelled.');
  }
}

const SCRIPT = 'https://accounts.google.com/gsi/client';
const LOAD_MS = 8000;

let loading: Promise<Gsi> | null = null;

/** Google's script, loaded once. */
function load(): Promise<Gsi> {
  const present = (): Gsi | undefined => (window as unknown as { google?: Gsi }).google?.accounts?.id ? (window as unknown as { google: Gsi }).google : undefined;
  loading ??= new Promise<Gsi>((resolve, reject) => {
    const ready = present();
    if (ready) return resolve(ready);
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    const timer = setTimeout(() => reject(new SheetUnavailable('the script did not load')), LOAD_MS);
    script.onload = () => {
      clearTimeout(timer);
      const gsi = present();
      if (gsi) resolve(gsi);
      else reject(new SheetUnavailable('the script did not start'));
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(new SheetUnavailable('the script is blocked'));
    };
    document.head.appendChild(script);
  }).catch((err) => {
    loading = null; // asked again at the next press
    throw err;
  });
  return loading;
}

/** What the sheet says when it is not shown, or closed: the reasons that mean the person closed it. */
const CLOSED = ['user_cancel', 'tap_outside', 'cancel_called'];

/** Shows the sheet and gives Google's ID token of the account the person taps. Throws `SheetClosed` or `SheetUnavailable`. */
export async function googleIdToken(clientId: string): Promise<string> {
  const gsi = await load();
  return new Promise<string>((resolve, reject) => {
    gsi.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => (response.credential ? resolve(response.credential) : reject(new SheetUnavailable('no token'))),
      use_fedcm_for_prompt: true,
      cancel_on_tap_outside: false,
      itp_support: true,
    });
    gsi.accounts.id.prompt((moment) => {
      try {
        const reason = moment.isNotDisplayed?.() ? moment.getNotDisplayedReason?.() : moment.isSkippedMoment?.() ? moment.getSkippedReason?.() : undefined;
        if (reason === undefined) return;
        reject(CLOSED.includes(reason) ? new SheetClosed() : new SheetUnavailable(reason));
      } catch {
        /* the browser's own sheet tells nothing more: the token, or nothing, comes through the callback */
      }
    });
  });
}
