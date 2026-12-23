import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iosHomeScreenApp, shareOrSavePdf } from './pdf.js';

/**
 * Nimish, 23 Dec: "Download PDF" on a Mac opened the share sheet (AirDrop, Messages, Copy) instead of saving the file.
 * A Download button saves; only the installed iPhone app, which cannot save a file, opens the share sheet.
 */
describe('a Download button saves the PDF', () => {
  const share = vi.fn(async () => undefined);
  const click = vi.fn();
  const pdf = () => new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
  const browser = (standalone?: boolean) =>
    vi.stubGlobal('navigator', { canShare: () => true, share, standalone });
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => pdf()),
    );
    vi.stubGlobal('document', { createElement: () => ({ click }) });
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    share.mockClear();
    click.mockClear();
  });

  it('a browser that can share files (Safari on a Mac, Chrome on a phone) still saves, with no share sheet', async () => {
    browser();
    expect(await shareOrSavePdf('/api/v1/reports/monthly.pdf', 'Monthly_report.pdf')).toBe(true);
    expect(share).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('the app installed on an iPhone home screen opens the share sheet, its only way to keep a file', async () => {
    browser(true);
    expect(iosHomeScreenApp()).toBe(true);
    expect(await shareOrSavePdf('/api/v1/reports/monthly.pdf', 'Monthly_report.pdf')).toBe(true);
    expect(share).toHaveBeenCalledTimes(1);
    expect(click).not.toHaveBeenCalled();
  });

  it('a PDF the server refuses is a failure, not a silent nothing', async () => {
    browser();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 500 })),
    );
    expect(await shareOrSavePdf('/api/v1/reports/monthly.pdf', 'Monthly_report.pdf')).toBe(false);
  });
});
