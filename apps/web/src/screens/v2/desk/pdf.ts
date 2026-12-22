import { getToken } from '../../../api.js';

/** A PDF the server makes, fetched with the sign-in token; null when it could not be fetched. */
async function fetchPdf(href: string): Promise<Blob | null> {
  const token = getToken();
  try {
    const res = await fetch(href, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}

function save(blob: Blob, file: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file;
  link.click();
  // Revoked a minute later, not at once: a phone browser can still be reading the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * A PDF the server makes (the day report, a ticket's report), fetched with the sign-in token and saved as `file`;
 * false when it could not be fetched. The one raw fetch of the desk: a PDF is a blob, not a JSON resource.
 */
export async function downloadPdf(href: string, file: string): Promise<boolean> {
  const blob = await fetchPdf(href);
  if (!blob) return false;
  save(blob, file);
  return true;
}

/**
 * The phone app's report button: a phone that can share files opens its share sheet (WhatsApp, Drive, save) with
 * the PDF; a computer, or a phone that cannot, saves it. Closing the share sheet without picking is not a failure.
 */
export async function shareOrSavePdf(href: string, file: string): Promise<boolean> {
  const blob = await fetchPdf(href);
  if (!blob) return false;
  const pdf = new File([blob], file, { type: 'application/pdf' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [pdf] })) {
    try {
      await navigator.share({ files: [pdf], title: file });
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return true;
    }
  }
  save(blob, file);
  return true;
}
