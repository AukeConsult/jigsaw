import { JigsawLanguages } from './language';
import { JigsawTexts, Worded } from './jigsaw-texts';

// **The link that is posted on social media.** A social site reads the page behind a link to show a preview of it, and runs no script: the app's own page tells it nothing about the picture. So the link
// points to a small page of the API (`/s/<picture>?l=<language>`) that carries the preview (the picture, its name and a few words) and sends a person on to the page before the puzzle. The words of that page
// are here, since the API makes it and the Share button of the app sends the same invitation with it.

/** Where the page of a posted link is: `/s/<picture>` (Hosting sends it to the API). */
export const SHARE_PATH = '/s';
/** The size of the picture of a preview: the shape the social sites show large. The whole picture is inside it. */
export const SHARE_CARD = { width: 1200, height: 630 } as const;
/** The longest text under the title of a preview. */
export const SHARE_TEXT_MAX = 200;

/** The words of the page of a link, in one language. */
export interface ShareWords {
  /** the language as the preview names it (`og:locale`) */
  readonly locale: string;
  /** the invitation under the picture of a shared picture */
  readonly invite: string;
  /** the invitation of a challenge: sent with its link, and under the picture of its preview */
  readonly challenge: string;
  /** what is said when no picture is shown (a link that does not open one) */
  readonly about: string;
  /** the words of the link on the page, for who is not sent on by itself */
  readonly open: string;
}

const WORDS: Readonly<Record<string, ShareWords>> = {
  en: { locale: 'en_GB', invite: "Put this picture together on Karin's jigsaw. No account needed.", challenge: "I challenge you to this jigsaw on Karin's jigsaw.", about: 'Make a jigsaw puzzle from any picture and put it together on the screen.', open: 'Open the puzzle' },
  nb: { locale: 'nb_NO', invite: "Pusle dette bildet i Karin's jigsaw. Du trenger ingen konto.", challenge: "Jeg utfordrer deg til dette puslespillet i Karin's jigsaw.", about: 'Lag et puslespill av et hvilket som helst bilde og pusle det på skjermen.', open: 'Åpne puslespillet' },
  sv: { locale: 'sv_SE', invite: "Lägg pussel med den här bilden i Karin's jigsaw. Inget konto behövs.", challenge: "Jag utmanar dig med det här pusslet i Karin's jigsaw.", about: 'Gör ett pussel av vilken bild som helst och lägg det på skärmen.', open: 'Öppna pusslet' },
  da: { locale: 'da_DK', invite: "Læg puslespil med dette billede i Karin's jigsaw. Du behøver ingen konto.", challenge: "Jeg udfordrer dig til dette puslespil i Karin's jigsaw.", about: 'Lav et puslespil af et hvilket som helst billede og læg det på skærmen.', open: 'Åbn puslespillet' },
  fi: { locale: 'fi_FI', invite: "Kokoa tämä kuva palapeliksi Karin's jigsaw -sovelluksessa. Tiliä ei tarvita.", challenge: "Haastan sinut tähän palapeliin Karin's jigsaw -sovelluksessa.", about: 'Tee mistä tahansa kuvasta palapeli ja kokoa se näytöllä.', open: 'Avaa palapeli' },
  de: { locale: 'de_DE', invite: "Setze dieses Bild bei Karin's jigsaw zusammen. Ganz ohne Konto.", challenge: "Ich fordere dich bei Karin's jigsaw zu diesem Puzzle heraus.", about: 'Mache aus jedem Bild ein Puzzle und setze es am Bildschirm zusammen.', open: 'Puzzle öffnen' },
  fr: { locale: 'fr_FR', invite: "Reconstituez cette image sur Karin's jigsaw. Aucun compte nécessaire.", challenge: "Je te défie à ce puzzle sur Karin's jigsaw.", about: 'Faites un puzzle de n’importe quelle image et reconstituez-le à l’écran.', open: 'Ouvrir le puzzle' },
  es: { locale: 'es_ES', invite: "Arma esta imagen en Karin's jigsaw. No necesitas cuenta.", challenge: "Te reto a este puzle en Karin's jigsaw.", about: 'Haz un puzle con cualquier imagen y ármalo en la pantalla.', open: 'Abrir el puzle' },
  nl: { locale: 'nl_NL', invite: "Leg deze afbeelding als puzzel in Karin's jigsaw. Je hebt geen account nodig.", challenge: "Ik daag je uit voor deze puzzel in Karin's jigsaw.", about: 'Maak van elke afbeelding een puzzel en leg hem op het scherm.', open: 'Puzzel openen' },
};

export class SharePage {
  /** The words of a language of the app (English for any other). */
  static words(language: string): ShareWords {
    return WORDS[language] ?? WORDS['en'];
  }

  /** The language of the page: the one the link says, else the one the picture's words are written in. */
  static language(asked: unknown, picture?: { language?: string } | null): string {
    return JigsawLanguages.is(asked) ? asked : JigsawLanguages.of(picture);
  }

  /** The link that is sent: the page of the preview, in the sender's language; a private picture's carries the key of the link, which the preview is read with. */
  static link(origin: string, jigsawId: string, language: string, key?: string): string {
    return `${origin}${SHARE_PATH}/${encodeURIComponent(jigsawId)}?l=${encodeURIComponent(language)}${key ? `&k=${encodeURIComponent(key)}` : ''}`;
  }

  /** Where a person who presses the link goes: the page before the puzzle. The key goes after `#`, where the app takes it from. */
  static playPath(jigsawId: string, key?: string): string {
    return `/play/round/${encodeURIComponent(jigsawId)}${key ? `#k=${encodeURIComponent(key)}` : ''}`;
  }

  /** The link of an invitation to a challenge: the page of its preview, which shows the picture and sends a person on to the round (`challengePath`). On a private picture of the sender's own it carries the key of the link, as `link` does. */
  static challengeLink(origin: string, jigsawId: string, playId: string, language: string, key?: string): string {
    return `${origin}${SHARE_PATH}/${encodeURIComponent(jigsawId)}/challenge/${encodeURIComponent(playId)}?l=${encodeURIComponent(language)}${key ? `&k=${encodeURIComponent(key)}` : ''}`;
  }

  /** Where a person who presses it goes: the page that shows the round. The key goes after `#`, as in `playPath`. */
  static challengePath(jigsawId: string, playId: string, key?: string): string {
    return `/play/challenge/${encodeURIComponent(jigsawId)}/${encodeURIComponent(playId)}${key ? `#k=${encodeURIComponent(key)}` : ''}`;
  }

  /** The title and the text of the preview of a picture: its name, and the invitation with the start of its description. */
  static of(picture: Worded, language: string): { title: string; text: string } {
    const words = JigsawTexts.pick(picture, language);
    const invite = SharePage.words(language).invite;
    const about = (words.description ?? '').replace(/\s+/g, ' ').trim();
    const all = about ? `${invite} ${about}` : invite;
    return { title: words.name.trim() || "Karin's jigsaw", text: all.length > SHARE_TEXT_MAX ? `${all.slice(0, SHARE_TEXT_MAX - 1).trimEnd()}…` : all };
  }
}
