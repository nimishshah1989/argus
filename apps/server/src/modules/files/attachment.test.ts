import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_BYTES, cleanName, sniff } from './attachment.js';

const zip = (inside: string) =>
  Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(inside)]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

describe('what a shared file is, by its first bytes (ADR 0125)', () => {
  it('knows photos and caps them at 5 MB', () => {
    expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({
      ok: true,
      kind: 'photo',
      mime: 'image/jpeg',
    });
    expect(sniff(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toMatchObject({
      ok: true,
      mime: 'image/webp',
    });
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(PHOTO_MAX_BYTES)]);
    expect(sniff(big)).toMatchObject({ ok: false });
  });

  it('knows PDF and the office formats, and refuses macros', () => {
    expect(sniff(Buffer.from('%PDF-1.4'))).toMatchObject({
      ok: true,
      kind: 'document',
      mime: 'application/pdf',
    });
    expect(sniff(zip('[Content_Types].xml xl/workbook.xml'))).toMatchObject({
      ok: true,
      ext: 'xlsx',
    });
    expect(sniff(zip('[Content_Types].xml word/ vbaProject.bin'))).toMatchObject({ ok: false });
    expect(sniff(OLE)).toMatchObject({ ok: true, kind: 'document' });
    expect(
      sniff(Buffer.concat([OLE, Buffer.from('_\0V\0B\0A\0_\0P\0R\0O\0J\0E\0C\0T', 'latin1')])),
    ).toMatchObject({ ok: false });
  });

  it('refuses anything else, whatever it is called', () => {
    expect(sniff(Buffer.alloc(0))).toMatchObject({ ok: false });
    expect(sniff(Buffer.from('MZ\x90\0'))).toMatchObject({ ok: false });
    expect(sniff(zip('just/a/zip.txt'))).toMatchObject({ ok: false });
    expect(sniff(Buffer.from('AC1027 drawing'))).toMatchObject({ ok: false });
  });

  it('keeps a file name short and safe for a header', () => {
    expect(cleanName('pump\r\nphoto"1".jpg', 'jpg')).toBe('pump photo 1 .jpg');
    expect(cleanName('', 'pdf')).toBe('file.pdf');
    expect(cleanName(`${'a'.repeat(200)}.pdf`, 'pdf')).toHaveLength(120);
  });
});
