import type { Manual, ManualKind } from '@uptimo/shared';
import type { DocumentRow } from '../repo/manuals.js';

/**
 * A ready manual whose stored pages are being read again (ADR 0473): a reading that ends always sets the pages read
 * to the page count, and a text PDF has no stored pages.
 */
export const isReadingAgain = (d: DocumentRow): boolean =>
  d.status === 'ready' && d.replacedAt === null && d.readPages > 0 && d.pagesRead < d.pages;

/** A manual as the API shows it (ADR 0165, ADR 0166). */
export const manualOf = (d: DocumentRow): Manual => ({
  id: d.id,
  title: d.title,
  make: d.make,
  model: d.model,
  machineId: d.machineId,
  status: d.status,
  problem: d.problem,
  pages: d.pages,
  textPages: d.textPages,
  replaced: d.replacedAt !== null,
  uploadedAt: d.createdAt.toISOString(),
  kind: (d.kind as ManualKind | null) ?? null,
  models: d.modelKeys,
  // Only a ready manual has read every page, unless it is being read again; a failed one stopped where it stopped.
  pagesRead: d.status === 'ready' && !isReadingAgain(d) ? d.pages : d.pagesRead,
  readingAgain: isReadingAgain(d),
  scanned: d.readPages > 0,
  pagesToCheck: d.pagesToCheck,
  checkedAt: d.checkedAt?.toISOString() ?? null,
  withheld: d.withheld,
  codeRows: d.codeRows,
  // Withheld rows never get a vector (they are never searched), so they do not count as waiting for one.
  meaningSearch: d.rows > d.withheld && d.rowsWithVector >= d.rows - d.withheld,
  words: d.words,
});
