import { getStorage } from "firebase-admin/storage";
import express from "express";
import { FeedItemData, PostBodies } from "../models";
import { apiRouter, bad } from "../common/http";
import { ImageStore, JIGSAW_ROOT, ThumbStore, sendStored, sendThumb, storageImageStore, storageThumbStore } from "./jigsaw-image";

// The images of a post: plain files that belong to it (not pictures to play: no jigsaw, no classification, no limits of an account). They are kept in the bucket under `jigsaw/posts/<post>/<image>/`, written and read
// by the service only, like the pictures of the jigsaws: the type is found from the first bytes, and a file comes back through the API (`GET /jigsaw-feed/:id/images/:image`, and `…/thumb` for a small copy). The
// same code answers as for the pictures (`sendStored`, `sendThumb`); the key of an image in a store is `<post>/<image>`. The routes that write them are in `feedManageRouter`, for who may change the post.

/** Where the images of the posts are kept (the bucket in the app, memory in the tests). */
export interface PostImageStore {
  /** the files, by the key `<post>/<image>` (`postImageKey`) */
  images: ImageStore;
  /** the small copies, by the same key */
  thumbs: ThumbStore;
  /** the images a post has, and when each was stored (milliseconds since 1970) */
  list(post: string): Promise<{ id: string; storedAt: number }[]>;
}

export const postImageKey = (post: string, image: string): string => `${post}/${image}`;

/** The folder of the images of the posts in the bucket. */
const POSTS_ROOT = `${JIGSAW_ROOT}/posts`;

/** The images in the bucket: `jigsaw/posts/<post>/<image>/picture`, with the small copy beside it. */
export function storagePostImages(root: string = POSTS_ROOT): PostImageStore {
  return {
    images: storageImageStore(root),
    thumbs: storageThumbStore(root),
    async list(post) {
      const prefix = `${root}/${post}/`;
      const [files] = await getStorage().bucket().getFiles({ prefix });
      return files.flatMap((file) => {
        const [image, name, ...more] = file.name.slice(prefix.length).split("/");
        return name === "picture" && !more.length ? [{ id: image, storedAt: Date.parse(String(file.metadata.timeCreated)) || 0 }] : [];
      });
    },
  };
}

/** Takes one image of a post away, and its small copy. */
export async function removePostImage(store: PostImageStore, post: string, image: string): Promise<void> {
  await store.images.remove(postImageKey(post, image));
  await store.thumbs.remove(postImageKey(post, image));
}

/** Takes every image of a post away (a failure is told and goes on: a file left over harms nobody, and what is deleted must not wait for it). */
export async function removePostImages(store: PostImageStore, post: string): Promise<void> {
  try {
    for (const image of await store.list(post)) await removePostImage(store, post, image.id);
  } catch (err) {
    console.warn(`The images of the post ${post} were not all taken away`, err);
  }
}

/**
 * `GET /jigsaw-feed/:id/images/:image` (and `HEAD`): an image of a post, and `…/thumb` its small copy, **for whoever has the address, whatever the time or who sees the post**, as the pictures of the jigsaws are read (the app
 * is not a safe, and an `<img>` carries no account, so the editor could not show the images of a post that is not published yet otherwise). 404 for an image there is not, and for a post that is no information or
 * never had an image. A browser may keep what it is sent for a day (an image is never replaced under its id).
 */
export function postImageRouter(deps: { store: PostImageStore; find(id: string): Promise<FeedItemData | null> }): express.Router {
  const router = apiRouter();
  router.use("/:id/images/:image", async (req, res, next) => {
    if (!PostBodies.isImageId(req.params.image)) return bad(res, "No such image.", 404);
    const post = await deps.find(String(req.params.id));
    if (post?.kind !== "info" || !post.hasImages) return bad(res, "No such post.", 404); // a post that never had an image has no file to look for
    next();
  });
  const key = (req: express.Request) => postImageKey(String(req.params.id), String(req.params.image));
  router.get("/:id/images/:image", (req, res) => sendStored(req, res, key(req), deps.store.images));
  router.get("/:id/images/:image/thumb", (req, res) => sendThumb(req, res, key(req), deps.store.images, deps.store.thumbs));
  return router;
}
