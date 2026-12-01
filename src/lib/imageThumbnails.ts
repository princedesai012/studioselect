const THUMBNAIL_MAX_DIMENSION = 600;
const THUMBNAIL_QUALITY = 0.78;

export function getThumbnailStoragePath(storagePath: string): string {
  return `thumbs/${storagePath}`;
}

/**
 * Generates a lightweight WebP (or JPEG fallback) thumbnail Blob in the browser
 * so large wedding galleries load quickly on mobile connections.
 */
export async function createImageThumbnail(file: File): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function") {
    return null;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    if (!width || !height) return null;

    const scale = Math.min(1, THUMBNAIL_MAX_DIMENSION / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (result) => resolve(result),
        "image/webp",
        THUMBNAIL_QUALITY
      );
    });

    if (blob) return blob;

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (result) => resolve(result),
        "image/jpeg",
        THUMBNAIL_QUALITY
      );
    });
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}
