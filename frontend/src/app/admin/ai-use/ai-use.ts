import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AiUsageList, AiUsageService } from '../ai-usage.service';
import { JigsawService } from '../../jigsaw/jigsaw.service';
import { JigsawUserService } from '../../jigsaw/jigsaw-user.service';
import { LoadMore } from '../../load-more/load-more';
import { Revealed } from '../../load-more/revealed';

/** What the AI has used for the account (`/jigsaw/ai-use`, for an admin): every call and the sum. For internal use: nothing is billed. */
@Component({
  selector: 'app-ai-use',
  imports: [DatePipe, RouterLink, TranslocoDirective, LoadMore],
  providers: [provideTranslocoScope('jigsawUser')],
  templateUrl: './ai-use.html',
})
export class AiUse {
  private readonly users = inject(JigsawUserService);
  private readonly aiUsages = inject(AiUsageService);
  private readonly jigsaws = inject(JigsawService);

  /** the calls and what they add up to (null: not read yet) */
  readonly aiUsage = signal<AiUsageList | null>(null);
  readonly aiFailed = signal(false);
  /** the calls are drawn a part at a time, the next part as the end of the table comes near */
  protected readonly revealed = new Revealed(() => this.aiUsage()?.items ?? []);
  /** the names of the jigsaws the calls were about */
  private readonly aiNames = signal<Readonly<Record<string, string>>>({});

  constructor() {
    effect(() => {
      const me = this.users.user();
      this.aiUsage.set(null);
      this.aiFailed.set(false);
      if (me) void this.load(me.id);
    });
  }

  protected jigsawName(id: string): string {
    return this.aiNames()[id] ?? id.slice(0, 6);
  }

  private async load(userId: string): Promise<void> {
    try {
      const list = await this.aiUsages.ofUser(userId);
      const ids = [...new Set(list.items.flatMap((u) => (u.jigsawId ? [u.jigsawId] : [])))];
      const named = await Promise.all(ids.map((id) => this.jigsaws.get(id).then((j) => [id, j?.name] as const).catch(() => [id, undefined] as const)));
      if (this.users.user()?.id !== userId) return;
      this.aiNames.set(Object.fromEntries(named.flatMap(([id, name]) => (name ? [[id, name]] : []))));
      this.aiUsage.set(list);
    } catch {
      this.aiFailed.set(true);
      this.aiUsage.set({ items: [], totals: { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, unbilledTokens: 0 } });
    }
  }
}
