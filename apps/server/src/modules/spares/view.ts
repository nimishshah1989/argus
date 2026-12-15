import { isLow, stockNow } from '@uptimo/domain';
import type { Spare, SpareLine } from '@uptimo/shared';
import type { LineRow, SpareRow } from './repo.js';

const iso = (date: Date | null): string | null => (date === null ? null : date.toISOString());

/** A stored spare as every reply shows it, with the stock worked out (ADR 0090, point 3). */
export function spareView(row: SpareRow): Spare {
  const now = stockNow(row.fileQty, row.used);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    nameGu: row.nameGu,
    nameHi: row.nameHi,
    unit: row.unit,
    critical: row.critical,
    criticalDecided: row.criticalDecidedAt !== null,
    aliases: row.aliases,
    minQty: row.minQty,
    unitCost: row.unitCost,
    fileQty: row.fileQty,
    fileAsOf: iso(row.fileAsOf),
    stockNow: now,
    low: isLow(now, row.minQty),
    pending: row.pending,
    active: row.active,
  };
}

export function lineView(row: LineRow): SpareLine {
  return {
    id: row.id,
    ticketId: row.ticketId,
    spareId: row.spareId,
    code: row.code,
    name: row.name,
    unit: row.unit,
    pending: row.pending,
    qty: row.qty,
    unitCost: row.unitCost,
    issuedAt: row.issuedAt.toISOString(),
    issuedByPersonId: row.issuedByPersonId,
    sentAt: iso(row.exportedAt),
    voidedAt: iso(row.voidedAt),
    overrideReason: row.overrideReason as SpareLine['overrideReason'],
  };
}
