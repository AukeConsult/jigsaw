import { JigsawLanguages } from './language';
import { JigsawTexts, Worded } from './jigsaw-texts';

// **The link that is posted on social media.** A social site reads the page behind a link to show a preview of it, and runs no script: the app's own page tells it nothing about the picture. So the link
// points to a small page of the API (`/s/<picture>`) that carries the preview (the picture, its name and a few words) and sends a person on to the welcome page of the picture. The words of that page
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
  /** what a challenge is called: first in the title of its preview */
  readonly challengeTitle: string;
  /** the invitation of a challenge: sent with its link, and under the picture of its preview */
  readonly challenge: string;
  /** what is said when no picture is shown (a link that does not open one) */
  readonly about: string;
  /** what is said of a shared account that has written nothing about itself */
  readonly account: string;
  /** what is said of a shared package that has no words of its own */
  readonly package: string;
}

const WORDS: Readonly<Record<string, ShareWords>> = {
  en: { locale: 'en_GB', invite: "Put this picture together on Karin's jigsaw. No account needed.", challengeTitle: 'Puzzle challenge', challenge: "I challenge you to this jigsaw on Karin's jigsaw.", about: 'Make a jigsaw puzzle from any picture and put it together on the screen.', account: "Pictures to put together on Karin's jigsaw.", package: "A package of pictures to put together on Karin's jigsaw." },
  nb: { locale: 'nb_NO', invite: "Pusle dette bildet i Karin's jigsaw. Du trenger ingen konto.", challengeTitle: 'Puslespillutfordring', challenge: "Jeg utfordrer deg til dette puslespillet i Karin's jigsaw.", about: 'Lag et puslespill av et hvilket som helst bilde og pusle det på skjermen.', account: "Bilder å pusle i Karin's jigsaw.", package: "En pakke med bilder å pusle i Karin's jigsaw." },
  sv: { locale: 'sv_SE', invite: "Lägg pussel med den här bilden i Karin's jigsaw. Inget konto behövs.", challengeTitle: 'Pusselutmaning', challenge: "Jag utmanar dig med det här pusslet i Karin's jigsaw.", about: 'Gör ett pussel av vilken bild som helst och lägg det på skärmen.', account: "Bilder att lägga pussel med i Karin's jigsaw.", package: "Ett paket med bilder att lägga pussel med i Karin's jigsaw." },
  da: { locale: 'da_DK', invite: "Læg puslespil med dette billede i Karin's jigsaw. Du behøver ingen konto.", challengeTitle: 'Puslespilsudfordring', challenge: "Jeg udfordrer dig til dette puslespil i Karin's jigsaw.", about: 'Lav et puslespil af et hvilket som helst billede og læg det på skærmen.', account: "Billeder til at lægge puslespil med i Karin's jigsaw.", package: "En pakke med billeder til at lægge puslespil med i Karin's jigsaw." },
  fi: { locale: 'fi_FI', invite: "Kokoa tämä kuva palapeliksi Karin's jigsaw -sovelluksessa. Tiliä ei tarvita.", challengeTitle: 'Palapelihaaste', challenge: "Haastan sinut tähän palapeliin Karin's jigsaw -sovelluksessa.", about: 'Tee mistä tahansa kuvasta palapeli ja kokoa se näytöllä.', account: "Kuvia koottavaksi Karin's jigsaw -sovelluksessa.", package: "Kuvapaketti koottavaksi Karin's jigsaw -sovelluksessa." },
  de: { locale: 'de_DE', invite: "Setze dieses Bild bei Karin's jigsaw zusammen. Ganz ohne Konto.", challengeTitle: 'Puzzle-Herausforderung', challenge: "Ich fordere dich bei Karin's jigsaw zu diesem Puzzle heraus.", about: 'Mache aus jedem Bild ein Puzzle und setze es am Bildschirm zusammen.', account: "Bilder zum Zusammensetzen bei Karin's jigsaw.", package: "Ein Paket mit Bildern zum Zusammensetzen bei Karin's jigsaw." },
  fr: { locale: 'fr_FR', invite: "Reconstituez cette image sur Karin's jigsaw. Aucun compte nécessaire.", challengeTitle: 'Défi puzzle', challenge: "Je te défie à ce puzzle sur Karin's jigsaw.", about: 'Faites un puzzle de n’importe quelle image et reconstituez-le à l’écran.', account: "Des images à reconstituer sur Karin's jigsaw.", package: "Un paquet d’images à reconstituer sur Karin's jigsaw." },
  es: { locale: 'es_ES', invite: "Arma esta imagen en Karin's jigsaw. No necesitas cuenta.", challengeTitle: 'Reto de puzle', challenge: "Te reto a este puzle en Karin's jigsaw.", about: 'Haz un puzle con cualquier imagen y ármalo en la pantalla.', account: "Imágenes para armar en Karin's jigsaw.", package: "Un paquete de imágenes para armar en Karin's jigsaw." },
  nl: { locale: 'nl_NL', invite: "Leg deze afbeelding als puzzel in Karin's jigsaw. Je hebt geen account nodig.", challengeTitle: 'Puzzeluitdaging', challenge: "Ik daag je uit voor deze puzzel in Karin's jigsaw.", about: 'Maak van elke afbeelding een puzzel en leg hem op het scherm.', account: "Afbeeldingen om te puzzelen in Karin's jigsaw.", package: "Een pakket afbeeldingen om te puzzelen in Karin's jigsaw." },
  it: { locale: 'it_IT', invite: "Componi questa immagine su Karin's jigsaw. Non serve un account.", challengeTitle: 'Sfida puzzle', challenge: "Ti sfido a questo puzzle su Karin's jigsaw.", about: 'Crea un puzzle da qualsiasi immagine e componilo sullo schermo.', account: "Immagini da comporre su Karin's jigsaw.", package: "Un pacchetto di immagini da comporre su Karin's jigsaw." },
  pt: { locale: 'pt_PT', invite: "Monte esta imagem no Karin's jigsaw. Não precisa de conta.", challengeTitle: 'Desafio de puzzle', challenge: "Desafio-te para este puzzle no Karin's jigsaw.", about: 'Crie um puzzle a partir de qualquer imagem e monte-o no ecrã.', account: "Imagens para montar no Karin's jigsaw.", package: "Um pacote de imagens para montar no Karin's jigsaw." },
  pl: { locale: 'pl_PL', invite: "Ułóż ten obraz w Karin's jigsaw. Nie potrzebujesz konta.", challengeTitle: 'Wyzwanie puzzlowe', challenge: "Rzucam ci wyzwanie: ułóż te puzzle w Karin's jigsaw.", about: 'Zrób puzzle z dowolnego obrazu i ułóż je na ekranie.', account: "Obrazy do ułożenia w Karin's jigsaw.", package: "Pakiet obrazów do ułożenia w Karin's jigsaw." },
  ja: { locale: 'ja_JP', invite: "Karin's jigsaw でこの画像のジグソーパズルを組み立てよう。アカウントは不要です。", challengeTitle: 'パズルチャレンジ', challenge: "Karin's jigsaw でこのジグソーパズルに挑戦しませんか？", about: 'どんな画像からでもジグソーパズルを作って、画面で組み立てましょう。', account: "Karin's jigsaw で組み立てられる画像。", package: "Karin's jigsaw で組み立てられる画像のパッケージ。" },
};

export class SharePage {
  /** The words of a language of the app (English for any other). */
  static words(language: string): ShareWords {
    return WORDS[language] ?? WORDS['en'];
  }

  /** The language of the page: the one the picture's words are written in (a link says nothing about who sends it). */
  static language(picture?: { language?: string } | null): string {
    return JigsawLanguages.of(picture);
  }

  /** The link that is sent: the page of the preview. **A link holds what is shared and nothing else**; a private picture's carries the key of the link, which opens that picture and the preview is read with. */
  static link(origin: string, jigsawId: string, key?: string): string {
    return `${origin}${SHARE_PATH}/${encodeURIComponent(jigsawId)}${key ? `?k=${encodeURIComponent(key)}` : ''}`;
  }

  /** Where a person who presses the link goes: the welcome page of the picture, which leads on to the page before the puzzle. The key goes after `#`, where the app takes it from. */
  static viewPath(jigsawId: string, key?: string): string {
    return `/play/pictureview/${encodeURIComponent(jigsawId)}${key ? `#k=${encodeURIComponent(key)}` : ''}`;
  }

  /** The link of a picture shared from the feed of its account (`/play/<alias>/list`): the same preview, and it leads to the picture under that account, with the way to the rest of its pictures. */
  static feedLink(origin: string, jigsawId: string): string {
    return `${SharePage.link(origin, jigsawId)}/feed`;
  }

  /** Where a person who presses it goes. */
  static feedPath(alias: string, jigsawId: string): string {
    return `/play/${encodeURIComponent(alias)}/picturesview/${encodeURIComponent(jigsawId)}`;
  }

  /** The link of a package shared from the feed of its account. */
  static packageLink(origin: string, packageId: string): string {
    return `${origin}${SHARE_PATH}/p/${encodeURIComponent(packageId)}`;
  }

  /** Where a person who presses it goes: the package under its account. */
  static packagePath(alias: string, packageId: string): string {
    return `/play/${encodeURIComponent(alias)}/packageview/${encodeURIComponent(packageId)}`;
  }

  /** The title and the text of the preview of a package: its own words. */
  static package(title: string, text: string | undefined, language: string): { title: string; text: string } {
    const about = (text ?? '').replace(/\s+/g, ' ').trim() || SharePage.words(language).package;
    return { title: title.trim() || "Karin's jigsaw", text: about.length > SHARE_TEXT_MAX ? `${about.slice(0, SHARE_TEXT_MAX - 1).trimEnd()}…` : about };
  }

  /** The link of an account's own page: by its id, so a changed alias does not break a link that was sent. */
  static accountLink(origin: string, userId: string): string {
    return `${origin}${SHARE_PATH}/u/${encodeURIComponent(userId)}`;
  }

  /** Where a person who presses it goes. */
  static accountPath(alias: string): string {
    return `/play/${encodeURIComponent(alias)}/list`;
  }

  /** The title and the text of the preview of an account: its name, and what it has written about itself. */
  static account(user: { username: string; name?: string; bio?: string }, language: string): { title: string; text: string } {
    const about = (user.bio ?? '').replace(/\s+/g, ' ').trim() || SharePage.words(language).account;
    return { title: `${user.name || user.username} – Karin's jigsaw`, text: about.length > SHARE_TEXT_MAX ? `${about.slice(0, SHARE_TEXT_MAX - 1).trimEnd()}…` : about };
  }

  /** The link of an invitation to a challenge: the page of its preview, which shows the picture and sends a person on to the round (`challengePath`). **The id of the round is all it takes**, also for a private picture. */
  static challengeLink(origin: string, jigsawId: string, playId: string): string {
    return `${origin}${SHARE_PATH}/${encodeURIComponent(jigsawId)}/challenge/${encodeURIComponent(playId)}`;
  }

  /** Where a person who presses it goes: the page that shows the round to somebody from outside, with no menu (`challengeview`, as `pictureview` for a picture; inside the app the page is `/play/challenge`, with a menu). */
  static challengePath(jigsawId: string, playId: string): string {
    return `/play/challengeview/${encodeURIComponent(jigsawId)}/${encodeURIComponent(playId)}`;
  }

  /** The title of the preview of a challenge: that it is one, which a post with only the card must say by itself, and the name of the picture when the link may show it. */
  static challengeTitle(language: string, picture?: Worded | null): string {
    const heading = SharePage.words(language).challengeTitle;
    return picture ? `${heading} – ${SharePage.of(picture, language).title}` : heading;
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
