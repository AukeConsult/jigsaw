import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { FeedAdminKind } from '../../../app/jigsaw/feed-admin.service';
import { PlayFeedForm } from '../../components/feed-form/feed-form';
import { FEED_ICONS, FEED_PATHS } from './feed-kind';

/** The page of the routes `/play/mine/info/new` and `/play/mine/info/:id` (and the same for `offers`; the route data `kind` says which): the heading and the way back round the form of the tile (`play-feed-form`). */
@Component({
  selector: 'play-feed-edit',
  imports: [TranslocoDirective, RouterLink, PlayFeedForm],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './feed-edit.html',
})
export class PlayFeedEdit {
  private readonly route = inject(ActivatedRoute);
  protected readonly kind: FeedAdminKind = this.route.snapshot.data['kind'];
  protected readonly id = this.route.snapshot.paramMap.get('id');
  protected readonly path = FEED_PATHS[this.kind];
  protected readonly icon = FEED_ICONS[this.kind];
}
