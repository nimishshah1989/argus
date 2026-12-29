import { parseCsv } from '@uptimo/shared/csv-grid';
import { fileHead, type FileHead, type HeadCell } from './column-match.js';

/**
 * The top of a chosen file, read in the browser so its columns can be matched before anything is sent (ADR 0342).
 * Null when the browser cannot read it: the file then goes to the server as it is, and the server says what is wrong.
 */
export async function readHead(file: File): Promise<FileHead | null> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (zip) {
      // Loaded only when a company's own Excel file is chosen.
      const { readSheet } = await import('read-excel-file/browser');
      return fileHead((await readSheet(file)) as HeadCell[][]);
    }
    const grid = parseCsv(new TextDecoder('utf-8').decode(bytes));
    return 'problem' in grid ? null : fileHead(grid);
  } catch {
    return null;
  }
}
