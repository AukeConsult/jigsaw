import { getFirestore } from "firebase-admin/firestore";
import { JIGSAW_INFO, PostBodies, PostBody } from "../models";

// The bodies of the posts (an information with a text to read, `post-body.ts` of the model). A body is not in the tile, so the feed and the home page never carry it: it is one document for each language in the
// subcollection `bodies` of the tile, `jigsaw-info/<tile id>/bodies/<language>`, read and written by the service only (the Admin SDK), like the tiles themselves. Deleting a tile does not delete a subcollection by
// itself, so the routes that delete a tile call `removeAll`.

/** Where the bodies of the posts are kept (Firestore in the app, a memory store in the tests). */
export interface PostBodyStore {
  /** the bodies of a post, an entry for each language that has one (none: it has no body) */
  list(id: string): Promise<PostBody[]>;
  /** keeps the body in its language (replaces the one that was there) */
  put(id: string, body: PostBody): Promise<void>;
  /** takes the body in one language away (a language with none is fine) */
  remove(id: string, language: string): Promise<void>;
  /** takes every body of the post away; a post with none is fine */
  removeAll(id: string): Promise<void>;
}

/** The bodies in the subcollection `bodies` of the tiles of a collection. */
export function firestorePostBodies(collection: string = JIGSAW_INFO): PostBodyStore {
  const bodies = (id: string) => getFirestore().collection(collection).doc(id).collection("bodies");
  return {
    async list(id) {
      const snap = await bodies(id).get();
      return PostBodies.read(snap.docs.map((d) => ({ ...(d.data() as object), language: d.id })));
    },
    async put(id, body) {
      const { language, ...rest } = body;
      await bodies(id).doc(language).set(rest);
    },
    async remove(id, language) {
      await bodies(id).doc(language).delete();
    },
    async removeAll(id) {
      const snap = await bodies(id).get();
      await Promise.all(snap.docs.map((d) => d.ref.delete()));
    },
  };
}
