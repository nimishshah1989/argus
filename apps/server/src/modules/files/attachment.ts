/**
 * What a file shared in a conversation is, decided by its first bytes and never by its name or declared type
 * (ADR 0125 decision 2). A photo is JPEG, PNG or WebP, at most 5 MB; a document is a PDF or a Word, Excel or
 * PowerPoint file, at most 10 MB. Everything else is refused: drawings, archives, programs, and any office file that
 * carries macros.
 */
export const PHOTO_MAX_BYTES = 5_242_880;
export const DOCUMENT_MAX_BYTES = 10_485_760;

export type Sniffed =
  | { ok: true; kind: 'photo' | 'document'; mime: string; ext: string }
  | { ok: false; problem: string };

const starts = (b: Buffer, ...bytes: number[]) => bytes.every((v, i) => b[i] === v);
const ascii = (b: Buffer, at: number, text: string) =>
  b.subarray(at, at + text.length).toString('latin1') === text;

const OFFICE = [
  {
    part: 'word/',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ext: 'docx',
  },
  {
    part: 'xl/',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ext: 'xlsx',
  },
  {
    part: 'ppt/',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ext: 'pptx',
  },
] as const;

/** A zip is an office file only when it says so inside and holds no macro project. */
function office(b: Buffer): Sniffed {
  const text = b.toString('latin1');
  if (!text.includes('[Content_Types].xml'))
    return {
      ok: false,
      problem: 'Only photos, PDF, Word, Excel and PowerPoint files can be shared',
    };
  if (/vbaProject\.bin|macroEnabled/i.test(text))
    return { ok: false, problem: 'Files with macros cannot be shared' };
  const found = OFFICE.find((o) => text.includes(o.part));
  return found
    ? { ok: true, kind: 'document', mime: found.mime, ext: found.ext }
    : { ok: false, problem: 'Only photos, PDF, Word, Excel and PowerPoint files can be shared' };
}

/** The old binary office formats (one container for .doc, .xls and .ppt): kept as one document type. */
const OLE = 'application/x-ole-storage';

export function sniff(b: Buffer): Sniffed {
  if (b.length === 0) return { ok: false, problem: 'The file is empty' };
  if (starts(b, 0xff, 0xd8, 0xff)) return photo(b, 'image/jpeg', 'jpg');
  if (starts(b, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    return photo(b, 'image/png', 'png');
  if (ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) return photo(b, 'image/webp', 'webp');
  if (b.length > DOCUMENT_MAX_BYTES)
    return { ok: false, problem: 'A document can be at most 10 MB' };
  if (ascii(b, 0, '%PDF-'))
    return { ok: true, kind: 'document', mime: 'application/pdf', ext: 'pdf' };
  if (starts(b, 0x50, 0x4b, 0x03, 0x04)) return office(b);
  if (starts(b, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) {
    // The old formats keep macros in a stream named "Macros" or "_VBA_PROJECT"; refuse a file that has one.
    return /M\0a\0c\0r\0o\0s|_\0V\0B\0A\0_\0P\0R\0O\0J\0E\0C\0T/.test(b.toString('latin1'))
      ? { ok: false, problem: 'Files with macros cannot be shared' }
      : { ok: true, kind: 'document', mime: OLE, ext: 'doc' };
  }
  return { ok: false, problem: 'Only photos, PDF, Word, Excel and PowerPoint files can be shared' };
}

function photo(b: Buffer, mime: string, ext: string): Sniffed {
  return b.length > PHOTO_MAX_BYTES
    ? { ok: false, problem: 'A photo can be at most 5 MB' }
    : { ok: true, kind: 'photo', mime, ext };
}

/** The sender's file name, cut to what the database keeps, with nothing that could break a header. */
export function cleanName(raw: string | undefined, ext: string): string {
  const base = [...(raw ?? '')]
    .map((c) => (c.charCodeAt(0) < 32 || '\\/"'.includes(c) ? ' ' : c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  const name = base === '' ? `file.${ext}` : base;
  return name.length > 120 ? `${name.slice(0, 116)}.${ext}`.slice(0, 120) : name;
}
