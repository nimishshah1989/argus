import type { FastifyInstance, FastifyRequest } from 'fastify';
import { canReadAudit, type ExportPmReport } from '@uptimo/domain';
import { apiError, auditFormsSchema, auditPeriodSchema, type AuditForms } from '@uptimo/shared';
import { withTenant } from '@uptimo/db';
import {
  loginNames,
  refuseSupport,
  requireAuth,
  tenantInfo,
  tenantSlugFromHost,
} from '../../identity/index.js';
import { audit } from '../../ops/index.js';
import { actorOf, plantToday, setting } from '../../plant/index.js';
import { loadEngineData, readProfile } from '../../analytics/index.js';
import { pmReportsForExport } from '../../tickets/index.js';
import { criticalSpares } from '../../spares/index.js';
import { renderOrBusy, sendBytes, type PdfDeps } from '../pdf-send.js';
import { renderPdf } from '../pdf.js';
import { exportDataFor } from '../export-data.js';
import { previousPeriod, summarize } from './summary.js';
import { buildAuditPack, type AuditPack, type ChangeEntry } from './build.js';
import { renderAuditPackHtml } from './html.js';
import { auditPackSheets } from './workbook.js';
import { writeXlsx } from '../xlsx.js';
import { contract } from '../../../kernel/index.js';

/** One pack never holds more than this many change lines: past it, the register says it was cut. */
const CHANGE_CAP = 5000;
const PAGE = 500;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function stamp(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

interface ChangeScope {
  tenantId: string;
  from: string;
  to: string;
  timeZone: string;
}

async function changesOf(
  tx: Parameters<typeof audit.page>[0],
  scope: ChangeScope,
): Promise<{ rows: ChangeEntry[]; cut: boolean }> {
  const { tenantId, from, to, timeZone } = scope;
  const raw: Awaited<ReturnType<typeof audit.page>> = [];
  let cursor: { at: string; id: string } | null = null;
  let more: boolean;
  for (;;) {
    const page = await audit.page(tx, {
      tenantId,
      loginIds: [],
      from,
      to,
      timeZone,
      cursor,
      limit: PAGE,
    });
    raw.push(...page.slice(0, PAGE));
    more = page.length > PAGE;
    const last = page[PAGE - 1];
    if (!more || last === undefined || raw.length >= CHANGE_CAP) break;
    cursor = { at: last.atKey, id: last.id };
  }
  const names = await loginNames(tx, [
    ...new Set(raw.map((r) => r.loginId).filter((id): id is string => !!id)),
  ]);
  const cut = more;
  const rows = raw.slice(0, CHANGE_CAP).map((r) => ({
    at: stamp(new Date(r.at), timeZone),
    who: (r.loginId ? names.get(r.loginId) : undefined) ?? 'system',
    action: r.action,
    entity: r.entity,
  }));
  return { rows: rows.reverse(), cut };
}

type Gate = { ctx: NonNullable<Awaited<ReturnType<typeof requireAuth>>>; from: string; to: string };

/** The signed-in admin or head and the asked period; null once the refusal is sent. */
async function gate(
  deps: PdfDeps,
  request: FastifyRequest,
  reply: import('fastify').FastifyReply,
): Promise<Gate | null> {
  const ctx = await requireAuth(deps.pool, request, reply);
  if (!ctx || refuseSupport(ctx, reply)) return null;
  if (!canReadAudit(actorOf(ctx))) {
    reply.code(403).send(apiError('forbidden', 'You do not have permission for this action'));
    return null;
  }
  const asked = auditPeriodSchema.safeParse(request.query);
  if (!asked.success) {
    reply
      .code(422)
      .send(
        apiError('validation', 'Use from and to dates like 2026-04-01, at most 400 days apart'),
      );
    return null;
  }
  const { from, to } = asked.data;
  return { ctx, from, to };
}

type Db = Parameters<typeof audit.page>[0];
type Who = { tenantId: string; loginId: string };

/** Everything one read of the plant gives: the pack for any period is then a pure build on it. */
async function loadInputs(tx: Db, ctx: Who) {
  const tenant = await tenantInfo(tx, ctx.tenantId);
  const data = await loadEngineData(tx, ctx.tenantId, false); // text as recorded (ADR 0229)
  const profile = await readProfile(tx, ctx.tenantId);
  const today = await plantToday(tx, ctx.tenantId);
  const stored = auditFormsSchema.safeParse(await setting(tx, ctx.tenantId, 'audit.forms'));
  const forms: AuditForms = stored.success ? stored.data : {};
  const exported = exportDataFor({
    data,
    profile,
    tenant: tenant.name,
    asOf: today,
    pmReports: await pmReportsForExport(tx, ctx.tenantId),
  });
  const names = await loginNames(tx, [ctx.loginId]);
  const spares = await criticalSpares(tx);
  return {
    spares,
    tenant,
    data,
    profile,
    today,
    forms,
    pmReports: (exported.pmReports ?? []) as readonly ExportPmReport[],
    by: names.get(ctx.loginId) ?? 'unknown',
  };
}

type Inputs = Awaited<ReturnType<typeof loadInputs>>;

function packFor(
  inputs: Inputs,
  period: { from: string; to: string },
  changes: readonly ChangeEntry[],
): AuditPack {
  return buildAuditPack({
    tenant: inputs.tenant.name,
    from: period.from,
    to: period.to,
    generatedOn: inputs.today,
    generatedBy: inputs.by,
    data: inputs.data,
    profile: inputs.profile,
    forms: inputs.forms,
    pmReports: inputs.pmReports,
    spares: inputs.spares,
    changes,
  });
}

/** The full pack for the PDF: the change log is read for the period and a cut one says so. */
async function loadPack(
  tx: Db,
  ctx: Who,
  period: { from: string; to: string },
): Promise<AuditPack> {
  const inputs = await loadInputs(tx, ctx);
  const changes = await changesOf(tx, {
    tenantId: ctx.tenantId,
    ...period,
    timeZone: inputs.tenant.time_zone,
  });
  const built = packFor(inputs, period, changes.rows);
  if (changes.cut) {
    const reg = built.registers.find((r) => r.id === 'changes');
    reg?.gaps.push(
      `Only the newest ${CHANGE_CAP} changes are printed; narrow the period to see the rest`,
    );
  }
  return built;
}

async function sendPack(
  deps: PdfDeps,
  request: FastifyRequest,
  reply: import('fastify').FastifyReply,
): Promise<void> {
  const asked = await gate(deps, request, reply);
  if (!asked) return;
  const { ctx, from, to } = asked;
  const pack = await withTenant(deps.pool, ctx.tenantId, (tx) => loadPack(tx, ctx, { from, to }));
  const slug = tenantSlugFromHost(request.headers.host ?? '') ?? 'plant';
  const pdf = await renderOrBusy(reply, () =>
    renderPdf(renderAuditPackHtml(pack), deps.chromiumPath),
  );
  if (!pdf) return;
  sendBytes(reply, pdf, `${slug.replace(/[^A-Za-z0-9-]+/g, '-')}-audit-pack-${from}-to-${to}.pdf`, {
    disposition: 'attachment',
  });
}

/** `GET /api/v1/reports/audit-pack.xlsx?from=&to=`: the same registers as sheets, for the plant that edits or sorts them. */
async function sendWorkbook(
  deps: PdfDeps,
  request: FastifyRequest,
  reply: import('fastify').FastifyReply,
): Promise<void> {
  const asked = await gate(deps, request, reply);
  if (!asked) return;
  const { ctx, from, to } = asked;
  const pack = await withTenant(deps.pool, ctx.tenantId, (tx) => loadPack(tx, ctx, { from, to }));
  const slug = tenantSlugFromHost(request.headers.host ?? '') ?? 'plant';
  sendBytes(
    reply,
    writeXlsx(auditPackSheets(pack)),
    `${slug.replace(/[^A-Za-z0-9-]+/g, '-')}-audit-pack-${from}-to-${to}.xlsx`,
    { type: XLSX_MIME, disposition: 'attachment' },
  );
}

/** `GET /api/v1/reports/audit-pack/summary?from=&to=`: the screen's readiness view, made when asked for, never stored. */
async function sendSummary(
  deps: PdfDeps,
  request: FastifyRequest,
  reply: import('fastify').FastifyReply,
): Promise<void> {
  const asked = await gate(deps, request, reply);
  if (!asked) return;
  const { ctx, from, to } = asked;
  const body = await withTenant(deps.pool, ctx.tenantId, async (tx) => {
    // One read of the plant, two builds, and no change-log scan: the screen shows readiness, not the log.
    const inputs = await loadInputs(tx, ctx);
    return summarize(
      packFor(inputs, { from, to }, []),
      packFor(inputs, previousPeriod(from, to), []),
      inputs.forms,
    );
  });
  reply.send(body);
}

/** `GET /api/v1/reports/audit-pack.pdf?from=&to=` makes the PDF; `/summary` is the screen's readiness view. */
export function registerAuditPackRoute(app: FastifyInstance, deps: PdfDeps): void {
  const period = contract({ query: auditPeriodSchema });
  app.get('/api/v1/reports/audit-pack/summary', period, (request, reply) =>
    sendSummary(deps, request, reply),
  );
  app.get('/api/v1/reports/audit-pack.xlsx', period, (request, reply) =>
    sendWorkbook(deps, request, reply),
  );
  app.get('/api/v1/reports/audit-pack.pdf', period, (request, reply) =>
    sendPack(deps, request, reply),
  );
}
