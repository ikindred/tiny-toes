import imageCompression from "browser-image-compression";

const AVATAR_SIZE_PX = 512;
const AVATAR_MAX_MB = 0.1;
const AVATAR_TYPE = "image/jpeg";
// JPEG (not WebP): older Safari silently falls back to PNG when asked to encode WebP, which would blow the size target.
const CANVAS_QUALITY = 0.9;
const UNREADABLE_PHOTO = "That file isn't a photo we can use. Try a JPG or PNG.";

/** Client-side: center-crop to a square, resize to 512x512, then compress to about 100 KB. */
export async function prepareAvatar(file: File): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    // "from-image" applies the EXIF rotation, so portrait phone photos aren't sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(UNREADABLE_PHOTO);
  }
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE_PX;
    canvas.height = AVATAR_SIZE_PX;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser can't process this photo.");
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, AVATAR_TYPE, CANVAS_QUALITY));
    if (!blob) throw new Error("Couldn't prepare the photo. Please try another one.");

    return await imageCompression(new File([blob], "avatar.jpg", { type: AVATAR_TYPE }), {
      maxSizeMB: AVATAR_MAX_MB, maxWidthOrHeight: AVATAR_SIZE_PX, fileType: AVATAR_TYPE, useWebWorker: true,
    });
  } finally {
    bitmap.close();
  }
}

/** Storage path inside the baby's own folder of the baby-media bucket. */
export const newAvatarPath = (babyId: string): string => `${babyId}/avatar-${crypto.randomUUID()}.jpg`;
