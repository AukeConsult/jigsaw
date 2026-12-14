import { Injectable, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { JigsawUsers, UserEdit } from '../models/shared/jigsaw-user';
import { SocialLinks } from '../models/shared/social-links';
import { reasonText } from '../core/reason';
import { pictureFromFile } from './account-picture';
import { FeedService } from './feed.service';
import { JigsawService } from './jigsaw.service';
import { JigsawUserService } from './jigsaw-user.service';
import { AccountLimits } from '../models/shared/account-limits';

/** how long the account form waits after the last change before it saves it */
const EDIT_PAUSE_MS = 800;

/**
 * Editing the account that plays, on the page of the account (`/play/account`): the form has the alias, the name, a picture, a text about oneself, links and a country, and **saves by itself** a pause after the
 * last change (there is no Save and nothing to press: what is waiting is saved when the form is closed or the page is left, `close`).
 * **The one thing that is asked first is a new alias of an account with a page of its own that has added pictures or packages**: it stops addresses from working, so it waits for a yes (`aliasWarning`). Nothing is saved while the name is empty, or the alias is not allowed or, when it is a new one, has not been looked up and found free.
 * The page shows the fields and calls this; it provides its own, so it starts new each time the page is opened.
 */
@Injectable()
export class AccountEdit {
  private readonly users = inject(JigsawUserService);
  private readonly jigsaws = inject(JigsawService);
  private readonly feed = inject(FeedService);

  /** the account that plays is being edited, and what is in the form */
  readonly editing = signal(false);
  readonly name = signal('');
  /** "Who am I": what the person writes about themselves */
  readonly bio = signal('');
  readonly username = signal('');
  /** what is typed in the field of a new link, and why it was not added */
  readonly linkText = signal('');
  readonly linkError = signal('');
  /** the country of the account ('' when it has none). **It follows the account**, like the language. */
  readonly country = linkedSignal(() => this.users.user()?.country ?? '');
  /** the picture in the form: undefined is the one the account has, null that it is taken away, a data address a new one that is chosen */
  readonly picture = signal<string | null | undefined>(undefined);
  readonly pictureFailed = signal(false);
  /** whether the alias typed in the form is free ('free'), has another account ('taken') or is not looked at (''): the same, or not yet looked up, or not allowed */
  readonly usernameCheck = signal<'' | 'free' | 'taken'>('');
  readonly error = signal('');
  readonly busy = signal(false);
  /** whether the account has added pictures or packages; null until that is answered */
  private readonly active = signal<boolean | null>(null);
  /** the new alias the person has said yes to, after the warning */
  private readonly agreed = signal('');
  /** the alias in the form is not saved: it stops addresses that may have been given out, and there is no yes yet */
  private readonly held = computed(() => {
    const current = this.users.user()?.username ?? '';
    return AccountLimits.hasFeed(this.users.user()) && JigsawUsers.changesAddress(current, this.username()) && JigsawUsers.normalised(this.username()) !== this.agreed() && this.active() !== false;
  });
  /** the person is told what the new alias stops from working, and asked: only for an alias that can be had */
  readonly aliasWarning = computed(() => this.held() && this.active() === true && this.usernameCheck() === 'free');

  /** told after a save that went through (a page that lists the accounts reads them again) */
  onSaved: () => unknown = () => undefined;

  private checkTimer: ReturnType<typeof setTimeout> | undefined;
  private editTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // an account that does not play any more is not edited
    effect(() => {
      if (!this.users.user()) untracked(() => this.editing.set(false));
    });
    // every change in the form is saved a pause after the last one: the pause starts again at each change, and nothing is saved while the form may not be saved
    effect(() => {
      if (!this.editing()) return;
      this.name();
      this.bio();
      this.username();
      this.country();
      this.picture();
      this.usernameCheck();
      this.held(); // a yes to the warning lets the alias be saved
      this.users.user(); // after a save the account is the form again: nothing is left to save
      untracked(() => {
        clearTimeout(this.editTimer);
        if (!Object.keys(this.change()).length || !this.savable()) return;
        this.editTimer = setTimeout(() => void this.save(), EDIT_PAUSE_MS);
      });
    });
  }

  open(): void {
    const me = this.users.user();
    if (!me) return;
    this.name.set(me.name);
    this.bio.set(me.bio ?? '');
    this.username.set(me.username);
    this.country.set(me.country ?? '');
    this.picture.set(undefined);
    this.pictureFailed.set(false);
    this.usernameCheck.set('');
    this.error.set('');
    this.linkText.set('');
    this.linkError.set('');
    this.agreed.set('');
    this.active.set(null);
    void this.askActive(me.id);
    this.editing.set(true);
  }

  /** Yes to the warning: the new alias is saved. */
  async changeAlias(): Promise<void> {
    this.agreed.set(JigsawUsers.normalised(this.username()));
    await this.flush();
  }

  /** No: the alias in the form is the one the account has again. */
  keepAlias(): void {
    clearTimeout(this.checkTimer);
    this.username.set(this.users.user()?.username ?? '');
    this.usernameCheck.set('');
  }

  /** Has the account added pictures (any, however they are shown) or packages that others see? What can not be read counts as yes, so the warning is given rather than left out. */
  private async askActive(id: string): Promise<void> {
    let active = true;
    try {
      const [pictures, packages] = await Promise.all([this.jigsaws.mineSearch(id, { sort: 'new', limit: 1, page: 1 }), this.feed.home({ account: id, kinds: ['package'], page: 1, limit: 1 })]);
      active = pictures.counts.all > 0 || packages.tiles.length > 0;
    } catch {
      /* not read */
    }
    if (this.users.user()?.id === id) this.active.set(active);
  }

  /** What is waiting is saved at once (when it may be). */
  async flush(): Promise<void> {
    clearTimeout(this.editTimer);
    if (Object.keys(this.change()).length && this.savable()) await this.save();
  }

  /** Close: what is waiting is saved, and the form is closed. */
  async close(): Promise<void> {
    await this.flush();
    if (!this.error()) this.editing.set(false);
  }

  /** An alias is typed in the form: a moment after the last key it is looked up, so the person sees at once whether it can be had (only the server knows; it also refuses a taken alias when saving). */
  onUsernameTyped(value: string): void {
    this.username.set(value);
    this.usernameCheck.set('');
    clearTimeout(this.checkTimer);
    const me = this.users.user();
    const wanted = JigsawUsers.normalised(value);
    if (!me || wanted === me.username || JigsawUsers.usernameError(wanted)) return;
    if (JigsawUsers.clashes(wanted)) return this.usernameCheck.set('taken'); // a page of the app
    this.checkTimer = setTimeout(async () => {
      const found = await this.users.lookup(wanted);
      if (JigsawUsers.normalised(this.username()) === wanted) this.usernameCheck.set(found && found.id !== me.id ? 'taken' : 'free');
    }, 400);
  }

  /**
   * A link is pasted into its field and added (the field is left, or Add or Enter is pressed): it is saved at once. The list is always the one the account has, so there is nothing of it in the form to keep in step.
   * What can not be added stays in the field, with the reason under it.
   */
  async addLink(typed: string): Promise<void> {
    this.linkText.set(typed);
    this.linkError.set('');
    const me = this.users.user();
    if (!me || !typed.trim() || this.busy()) return;
    // (checked as it is typed, so the reason is the one for what was typed)
    const links = [...(me.links ?? []), typed];
    const refused = SocialLinks.error(links);
    if (refused) return this.linkError.set(reasonText(refused));
    if (await this.send({ links: SocialLinks.stored(links) })) this.linkText.set('');
  }

  async removeLink(link: string): Promise<void> {
    const me = this.users.user();
    if (!me || this.busy()) return;
    this.linkError.set('');
    await this.send({ links: (me.links ?? []).filter((l) => l !== link) });
  }

  /** A file is chosen for the picture: it is cut square and shrunk (it is saved by itself a moment later). */
  async onPicture(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    if (!file) return;
    this.pictureFailed.set(false);
    try {
      this.picture.set(await pictureFromFile(file));
    } catch {
      this.pictureFailed.set(true);
    }
  }

  /** What the form changes in the account: only what differs from it (nothing: an empty object). */
  private change(): UserEdit {
    const me = this.users.user();
    const change: UserEdit = {};
    if (!me) return change;
    if (this.name().trim() !== me.name) change.name = this.name();
    if (this.bio().trim() !== (me.bio ?? '')) change.bio = this.bio();
    if (this.username().trim().toLowerCase() !== me.username && !this.held()) change.username = this.username();
    if (this.country() !== (me.country ?? '')) change.country = this.country();
    if (this.picture() !== undefined && (this.picture() !== null || me.pictureAt)) change.picture = this.picture();
    return change;
  }

  /** Whether what is in the form may be saved: it has a name, and an alias that is allowed and, when it is a new one, has been looked up and is free. */
  private savable(): boolean {
    const wanted = JigsawUsers.normalised(this.username());
    if (!this.name().trim() || JigsawUsers.usernameError(wanted)) return false;
    return wanted === this.users.user()?.username || this.usernameCheck() === 'free';
  }

  /** The changes are saved: only what differs from the account is sent. The form stays open. */
  private async save(): Promise<void> {
    const change = this.change();
    if (Object.keys(change).length) await this.send(change);
  }

  /** Sends a change of the account: whether it went through; why not is kept in `error`. */
  private async send(change: UserEdit): Promise<boolean> {
    this.busy.set(true);
    this.error.set('');
    const error = await this.users.update(change);
    this.busy.set(false);
    if (error) this.error.set(error);
    else await this.onSaved();
    return !error;
  }
}
