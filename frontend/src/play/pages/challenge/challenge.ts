import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { BackLink } from '../../../app/back-link/back-link';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { PlaysService } from '../../../app/jigsaw/plays.service';
import { RoundItem } from '../../../app/jigsaw/round-item/round-item';
import { keepShareKey } from '../../../app/jigsaw/share-keys';
import { JigsawSpec } from '../../../app/models/shared/jigsaw-settings';
import { PlaySpec } from '../../../app/models/shared/play';

/**
 * The page of the route `/play/challenge/:jigsawId/:playId`, where the invitation of the Challenge button leads: **it shows the round** (`app-round-item`, as in the lists, with the picture and its name). What may be seen is
 * the server's to say, as for any round: a private round is not shown to others, nor a round of a private picture unless the link carried its key (kept on the device and taken out of the address), and the page says so.
 * **Playing a challenge is not built yet** (`TODO.md`), which the page says too.
 */
@Component({
  selector: 'play-challenge',
  imports: [RouterLink, TranslocoDirective, BackLink, RoundItem],
  providers: [provideTranslocoScope('play', 'jigsawList', 'jigsawPlay')],
  host: { class: 'd-block' },
  templateUrl: './challenge.html',
})
export class PlayChallenge implements OnInit {
  private readonly jigsaws = inject(JigsawService);
  private readonly plays = inject(PlaysService);
  private readonly images = inject(JigsawImageService);
  protected readonly users = inject(JigsawUserService);
  protected readonly texts = inject(JigsawWords);
  private readonly address = inject(ActivatedRoute).snapshot;
  private readonly router = inject(Router);

  protected readonly state = signal<'reading' | 'shown' | 'gone' | 'failed'>('reading');
  protected readonly jigsaw = signal<JigsawSpec | null>(null);
  protected readonly play = signal<PlaySpec | null>(null);

  async ngOnInit(): Promise<void> {
    const [jigsawId, playId] = [this.address.paramMap.get('jigsawId') ?? '', this.address.paramMap.get('playId') ?? ''];
    if (keepShareKey(jigsawId, this.address.fragment)) await this.router.navigate(['/play/challenge', jigsawId, playId], { replaceUrl: true });
    try {
      await this.users.load(); // who asks is known first: what may be seen depends on it
      const jigsaw = await this.jigsaws.get(jigsawId);
      const detail = jigsaw && (await this.plays.get(jigsawId, playId).catch((err) => (err?.status === 404 ? null : Promise.reject(err))));
      if (!jigsaw || !detail) return this.state.set('gone');
      this.jigsaw.set(jigsaw);
      this.play.set(detail.play);
      this.state.set('shown');
    } catch {
      this.state.set('failed');
    }
  }

  protected pictureUrl(jigsaw: JigsawSpec): string {
    return this.images.thumbUrl(jigsaw);
  }
}
