/** The longest side of an image of a post, in pixels: more than a page of text shows, and a photo of a phone is far more. */
export const POST_IMAGE_SIDE = 1600;

/** A file that is small already is sent as it is (1.5 MB). */
const KEEP_BYTES = 1_500_000;

/**
 * An image, or a photo, made ready to be sent to a post: a photo of a phone is often 5 to 10 MB and much larger than the page shows, so one that is bigger than `POST_IMAGE_SIDE` or 1.5 MB is drawn smaller and sent as a
 * JPEG (turned as the camera held it). A small file, or one the browser cannot read, is sent as it is: the service decides what it accepts.
 */
export async function shrinkImage(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, POST_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= KEEP_BYTES) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
