import type { PoolClient } from 'pg';
import type { Figures } from '@uptimo/domain';
import { isBreakdownChannel } from '@uptimo/shared';
import * as tm from './mapper.js';
import * as sql from './repo/ticket.js';
import { ticketRowById } from './repo/list.js';

/**
 * A breakdown's figures as the ticket page, its PDF and its WhatsApp text print them (Bhaven's 22 Dec note D6): each
 * moment read at its clock minute, so they add up and a PDF never says Response 2 where the page says 1. Null when
 * there is no ticket, or it keeps its stored minutes (imported history, planned work). The API's own `figures` keep
 * the old system's rounding, which the parity tests check; nothing stored changes.
 */
export async function shownFigures(
  client: PoolClient,
  tenantId: string,
  ticketId: string,
): Promise<Figures | null> {
  const row = (await ticketRowById(client, tenantId, ticketId)) as Record<string, unknown> | null;
  if (!row || !isBreakdownChannel(row.raised_channel as string | null)) return null;
  return tm.recomputeFigures(
    tm.rowToTicket(row),
    await sql.loadEvents(client, ticketId),
    await sql.loadSegments(client, ticketId),
    { overrides: (row.overrides as Record<string, unknown>) ?? {}, now: new Date(), clock: true },
  );
}
