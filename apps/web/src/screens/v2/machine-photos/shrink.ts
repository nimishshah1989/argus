import { shrunkSize } from './model.js';

/**
 * A phone photo made small enough to send and read (ADR 0380): its long side to 2,000 px, as a JPEG. A plate stays
 * legible at that size, and the reader takes a picture up to about 3.75 MB. A browser that cannot draw the photo
 * sends it as it is; the server refuses one that is too large, in words.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const size = shrunkSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    if (!blob) return file;
    const name = file.name.replace(/\.[a-z0-9]+$/i, '') || 'photo';
    return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
