/**
 * What is in stock now (ADR 0090, point 3). The plant's SAP holds the stock; Argus holds the figure of the last stock
 * file and the lines issued on jobs. The spares repo adds up the lines that still count against the file's figure (not
 * voided, and not sent to the stores before the figure was taken); the arithmetic on that sum is here.
 */

/** Three decimals, as the columns hold: 0.1 + 0.2 must not print 0.30000000000000004, and nothing prints as -0. */
export const qty3 = (value: number): number => Math.round(value * 1000) / 1000 + 0;

/** The stock now, or null when no stock file has named the spare (unknown is not zero). */
export function stockNow(fileQty: number | null, usedSince: number): number | null {
  return fileQty === null ? null : qty3(fileQty - usedSince);
}

/** Low: a minimum is set, the stock is known, and it is at or below the minimum. */
export function isLow(now: number | null, minQty: number | null): boolean {
  return now !== null && minQty !== null && now <= minQty;
}

/** How much a line of `qty` would take the stock below zero; 0 when it fits or the stock is unknown. */
export function shortBy(now: number | null, qty: number): number {
  return now === null ? 0 : Math.max(0, qty3(qty - now));
}
