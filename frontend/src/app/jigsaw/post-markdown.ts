import { signal } from '@angular/core';
import { MarkdownContext } from '../core/markdown';
import { PostBodies } from '../models/shared/post-body';
import { FeedService } from './feed.service';
import { JigsawImageService } from './jigsaw-image.service';

/**
 * **Where the things a post names lead**, for `renderMarkdown`: its own images (read by the post's id), a picture (its round, where one starts it), a package and another post, and the small copy of a picture for its
 * card. The page of a post and the preview in its editor draw a text the same way, by this.
 */
export function postContext(feed: FeedService, pictures: JigsawImageService, postId: string, playLabel: string, packageLabel: string, covers: PackageCovers): MarkdownContext {
  return {
    imageSrc: (image) => feed.postImageUrl(postId, image),
    pageOf: (kind, id) => `/play/${kind === 'picture' ? 'round' : kind}/${encodeURIComponent(id)}`,
    thumbOf: (id) => pictures.thumbUrl({ id }),
    playLabel,
    packageLabel,
    coversOf: (id) => covers.of(id),
  };
}

/** how many pictures of a package its card shows (only that many are asked for) */
const COVERS = 3;

/**
 * **A few pictures of each package a text names**, for the cards of packages: read once for each package, after the text is drawn the first time (the card has its icon until then), and the page draws again (`size` says that
 * something came). Nothing is shown of what cannot be read.
 */
export class PackageCovers {
  private readonly covers = signal<ReadonlyMap<string, string[]>>(new Map());
  private readonly asked = new Set<string>();

  constructor(private readonly feed: FeedService) {}

  /** how many packages are known: a text drawn for fewer is drawn again */
  size(): number {
    return this.covers().size;
  }

  of(id: string): readonly string[] {
    return this.covers().get(id) ?? [];
  }

  /** Reads the packages the text names that are not asked for yet. */
  want(markdown: string): void {
    for (const id of PostBodies.references(markdown).packages) {
      if (this.asked.has(id)) continue;
      this.asked.add(id);
      void this.feed.package(id, COVERS).then((found) => {
        const ids = found?.pictures.map((picture) => picture.id) ?? [];
        if (ids.length) this.covers.update((now) => new Map(now).set(id, ids));
      });
    }
  }
}
