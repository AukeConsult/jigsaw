import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../core/i18n';
import { authMessage } from '../auth-errors';
import { AuthService } from '../auth.service';
import { LogonLanding } from '../logon-landing';
import { LogonReturn } from '../../models/shared/logon';

/** The page the emailed link opens: it finishes the sign-in. */
@Component({
  selector: 'app-login-link',
  imports: [RouterLink, TranslocoDirective],
  providers: [provideTranslocoScope('logons')],
  templateUrl: './login-link.html',
})
export class LoginLink {
  private readonly auth = inject(AuthService);
  private readonly landing = inject(LogonLanding);
  /** what the person was doing when they came to log on (the link carries it), and the same as the query of the other sign-in pages */
  private readonly errand = LogonReturn.read(inject(ActivatedRoute).snapshot.queryParams);
  protected readonly query = LogonReturn.query(this.errand);

  /** false when this page was not opened from a sign-in link (or the link is broken) */
  protected readonly valid = this.auth.isSignInLink();
  protected readonly needEmail = signal(false);
  protected readonly email = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    if (!this.valid) return;
    const remembered = this.auth.rememberedEmail();
    if (remembered) void this.finish(remembered); // the same device: no need to ask
    else this.needEmail.set(true); // the link was opened on another device: the address is confirmed
  }

  protected submit(): void {
    const email = this.email().trim();
    if (email) void this.finish(email);
  }

  private async finish(email: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.completeSignInLink(email);
      await this.landing.go(this.errand);
    } catch (err) {
      this.error.set(authMessage(err, tr('logons.loginLink.failed', 'Could not sign you in with this link. Ask for a new one.')));
      this.needEmail.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
