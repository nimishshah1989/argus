import type { PoolClient } from 'pg';
import { workbookBytes } from '@uptimo/shared/xlsx';
import type { ConsumptionFileReply, ConsumptionReply } from '@uptimo/shared';
import type { AuthContext } from '../../kernel/index.js';
import { audit } from '../ops/index.js';
import { machinesByIds } from '../plant/index.js';
import { ticketFactsByIds } from '../tickets/index.js';
import type { LineRow } from './repo.js';
import { consumptionState, linesSentAt, markLinesSent } from './repo/files.js';

export interface ConsumptionFile {
  sentAt: Date;
  bytes: Uint8Array;
  lines: number;
}

export const consumptionFileName = (sentAt: Date): string =>
  `spares-used-${sentAt.toISOString().slice(0, 19).replace(/[:T]/g, '-')}.xlsx`;

const named = (sentAt: Date, lines: number): ConsumptionFileReply => ({
  sentAt: sentAt.toISOString(),
  lines,
  fileName: consumptionFileName(sentAt),
});

const HEADINGS = [
  'Spare code',
  'Spare name',
  'Quantity',
  'Unit',
  'Used on',
  'Ticket',
  'Machine',
  'Note',
];

/** The workbook the stores person posts into SAP: one row per line, plain columns, nothing merged or coloured. */
async function fileOf(
  tx: PoolClient,
  tenantId: string,
  sentAt: Date,
  lines: LineRow[],
): Promise<ConsumptionFile> {
  const tickets = await ticketFactsByIds(tx, tenantId, [...new Set(lines.map((l) => l.ticketId))]);
  const ticketById = new Map(tickets.map((t) => [t.id, t]));
  const machineIds = [...new Set(tickets.flatMap((t) => (t.machineId ? [t.machineId] : [])))];
  const machines = new Map(
    (await machinesByIds(tx, tenantId, machineIds)).map((m) => [m.id, m.code]),
  );
  const rows = lines.map((line) => {
    const ticket = ticketById.get(line.ticketId);
    return [
      line.pending ? '' : line.code,
      line.name,
      line.qty,
      line.unit,
      line.issuedAt.toISOString().slice(0, 10),
      ticket?.ref ?? '',
      (ticket?.machineId && machines.get(ticket.machineId)) || '',
      line.pending ? 'Not in the spare list: typed on the job' : '',
    ];
  });
  return {
    sentAt,
    lines: lines.length,
    bytes: workbookBytes([{ name: 'Spares used', rows: [HEADINGS, ...rows] }]),
  };
}

/**
 * Every line not yet sent is marked sent, and the new file is named (ADR 0090, point 7). The bytes are fetched after,
 * by the file's time, so a download lost on a bad network loses nothing: the file can be had again. Null when nothing
 * waits: an empty file would be posted as "nothing was used", which is a different statement from "nothing new".
 */
export async function newConsumptionFile(
  tx: PoolClient,
  ctx: AuthContext,
): Promise<ConsumptionFileReply | null> {
  const sentAt = await markLinesSent(tx);
  if (!sentAt) return null;
  const lines = (await linesSentAt(tx, sentAt)).length;
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.consumption.file',
    entity: 'spare_issue',
    entityId: null,
    before: null,
    after: { sentAt: sentAt.toISOString(), lines },
  });
  return named(sentAt, lines);
}

/** The same file again, by the time it was made; null when no file was made at that time. */
export async function consumptionFileAt(
  tx: PoolClient,
  tenantId: string,
  sentAt: Date,
): Promise<ConsumptionFile | null> {
  const lines = await linesSentAt(tx, sentAt);
  return lines.length === 0 ? null : fileOf(tx, tenantId, sentAt, lines);
}

export async function consumption(tx: PoolClient): Promise<ConsumptionReply> {
  const state = await consumptionState(tx);
  return {
    waiting: state.waiting,
    files: state.files.map((file) => named(file.sentAt, file.lines)),
  };
}
