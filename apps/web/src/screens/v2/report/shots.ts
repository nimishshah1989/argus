import { FEEDBACK_SHOT_MAX_BYTES, FEEDBACK_SHOT_MAX_SIDE } from '@uptimo/shared';

/** A picture ready to send: its JPEG bytes as base64, and a link to show it on the page. */
export interface Shot {
  id: string;
  data: string;
  url: string;
}

const QUALITIES = [0.82, 0.7, 0.55];

function toBase64(bytes: ArrayBuffer): string {
  let text = '';
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 0x8000)
    text += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(text);
}

/**
 * Any picture the browser can draw (a phone screenshot, a camera photo, an iPhone's HEIC) is drawn again as a JPEG,
 * its longest side at most 1600 px, made smaller until it fits 1.5 MB. Null when it cannot be drawn or never fits.
 */
export async function prepareShot(file: File): Promise<Shot | 'not-picture' | 'too-big'> {
  if (!file.type.startsWith('image/') || typeof createImageBitmap !== 'function')
    return 'not-picture';
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    return 'not-picture';
  }
  const scale = Math.min(1, FEEDBACK_SHOT_MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of QUALITIES) {
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, 'image/jpeg', quality),
    );
    if (blob && blob.size <= FEEDBACK_SHOT_MAX_BYTES)
      return {
        id: `${file.name}-${file.size}-${Date.now()}`,
        data: toBase64(await blob.arrayBuffer()),
        url: URL.createObjectURL(blob),
      };
  }
  return 'too-big';
}
