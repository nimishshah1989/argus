import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { canAnalytics } from '@uptimo/domain';
import type { AssetKind, ServiceExpiryLine, ServiceExpiryReply } from '@uptimo/shared';
import { withTenant } from '../../kernel/index.js';
import { createRedactor, redactionTerms, requireAuth } from '../identity/index.js';
import { actorOf, forbidden } from './actor.js';
import { serviceExpiryRows } from './repo/asset-registers.js';

/**
 * Analytics' Contracts and tests (ADR 0344): every AMC, warranty, legal test and calibration line with its end or due
 * day, and the plant's machines, for whoever reads the Machines register. Read only; the states are worked out in the
 * page. A line's type is its `service_type` name, or for an older row its note (the note passes the redactor).
 */

type Row = Record<string, unknown>;
const NOT_RENEWING = ' · not renewing';
const SEPARATOR = '·';
/** The platform's old reminder, for a row stored without one. */
const DEFAULT_REMIND = 15;
const DUE_KINDS: ReadonlySet<string> = new Set(['legal', 'calibration']);
const KIND_LABEL: Record<AssetKind, string> = {
  amc: 'AMC',
  warranty: 'Warranty',
  legal: 'Legal compliance',
  calibration: 'Calibration',
};

/** An older row's type and form back from its note: "AMC · not renewing", "Test Of Pressure Vessel · Form No 11". */
function fromNote(kind: AssetKind, note: string): { type: string; form: string | null } {
  const text = note.endsWith(NOT_RENEWING) ? note.slice(0, -NOT_RENEWING.length) : note;
  const at = text.indexOf(SEPARATOR);
  const name = (at < 0 ? text : text.slice(0, at)).trim();
  const rest = at < 0 ? '' : text.slice(at + 1).trim();
  return {
    type: name === '' ? KIND_LABEL[kind] : name,
    form: DUE_KINDS.has(kind) && rest !== '' ? rest : null,
  };
}

const textOrNull = (value: unknown, clean: (text: string) => string): string | null =>
  value === null || value === undefined ? null : clean(String(value));

/** A test watches its due day, a contract its end; a row that stored the other one still has a day. */
function dayOf(kind: AssetKind, row: Row): string | null {
  const [first, second] = DUE_KINDS.has(kind)
    ? [row.due_on, row.ends_on]
    : [row.ends_on, row.due_on];
  return ((first ?? second) as string | null) ?? null;
}

export function expiryLine(row: Row, clean: (text: string) => string): ServiceExpiryLine {
  const kind = row.kind as AssetKind;
  const note = textOrNull(row.notes, clean) ?? '';
  const typed = row.type_name
    ? { type: String(row.type_name), form: (row.type_form as string | null) ?? null }
    : fromNote(kind, note);
  return {
    id: row.id as string,
    machineId: (row.machine_id as string | null) ?? null,
    kind,
    type: typed.type,
    form: typed.form,
    vendor: textOrNull(row.vendor, clean),
    endsOn: dayOf(kind, row),
    notRenewing: row.not_renewing === true || note.endsWith(NOT_RENEWING),
    remindDays: typeof row.lead_days === 'number' ? row.lead_days : DEFAULT_REMIND,
  };
}

async function expiryReply(pool: Pool, tenantId: string): Promise<ServiceExpiryReply> {
  return withTenant(pool, tenantId, async (tx) => {
    const redactor = createRedactor(await redactionTerms(tx, tenantId));
    const clean = (text: string) => redactor.redact(text) as string;
    const { machines, lines } = await serviceExpiryRows(tx);
    return {
      machines: machines.map((m) => ({ id: m.id as string, code: m.code as string })),
      lines: lines.map((row) => expiryLine(row, clean)),
    };
  });
}

export function registerServiceExpiryRoute(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/services/expiry', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canAnalytics(actorOf(ctx))) return forbidden(reply);
    reply.send(await expiryReply(pool, ctx.tenantId));
  });
}
