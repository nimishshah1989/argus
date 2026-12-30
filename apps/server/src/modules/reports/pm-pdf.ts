import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { canReadPmOccurrences } from '@uptimo/domain/pm-lifecycle';
import { apiError, isUuid, type PmChecklistItem, type PmReport } from '@uptimo/shared';
import { withTenant } from '@uptimo/db';
import { peopleByIds, requireAuth, tenantInfo } from '../identity/index.js';
import { actorOf, docHeadsOf, pmChecklistFor, pmPlanById, setting } from '../plant/index.js';
import { plannedOnOfTicket, requestsOfTicket } from '../pm/index.js';
import { loadReport, pdfTicketRow, pmJobPeople } from '../tickets/index.js';
import { withMachines } from './machines.js';
import { renderPdf } from './pdf.js';
import { renderOrBusy, sendBytes, type PdfDeps } from './pdf-send.js';
import { renderPmReportHtml, type PmPdfInput } from './pm-pdf-template.js';

type Row = Record<string, unknown>;

/** The title and points a report was filed on; one from before they were kept with it prints the list as it is now. */
async function askedOn(
  client: PoolClient,
  tenantId: string,
  machineId: string | null,
  report: PmReport,
): Promise<{ title: string | null; items: readonly PmChecklistItem[] }> {
  if (report.asked) return report.asked;
  const plan = report.planId ? await pmPlanById(client, tenantId, report.planId) : null;
  const items = (await pmChecklistFor(client, tenantId, machineId, plan)) as PmChecklistItem[];
  return { title: plan?.title ?? null, items };
}

/** A filed PM report's sheet as it stands now, or why there is none. */
async function pmPdfInput(
  client: PoolClient,
  tenantId: string,
  ticketId: string,
): Promise<PmPdfInput | 'missing' | 'no-report'> {
  const found = await pdfTicketRow(client, tenantId, ticketId);
  if (found.length === 0) return 'missing';
  const row = (await withMachines(client, tenantId, found))[0] as Row;
  const stored = await loadReport(client, ticketId);
  const report = stored?.pmReport;
  if (!stored || !report) return 'no-report';
  const machineId = (row.machine_id as string | null) ?? null;
  const asked = await askedOn(client, tenantId, machineId, report);
  const ids = await pmJobPeople(client, tenantId, ticketId);
  const names = new Map((await peopleByIds(client, tenantId, ids)).map((p) => [p.id, p.name]));
  const tenant = await tenantInfo(client, tenantId);
  const ref = row.ref as string;
  return {
    tenant: { name: tenant.name as string, timeZone: tenant.time_zone as string },
    formNo: docHeadsOf(await setting(client, tenantId, 'audit.forms'))?.pmReport?.formNo ?? null,
    ref,
    numbered: !ref.startsWith('PMD-'),
    machine: {
      code: (row.machine_code as string | null) ?? null,
      category: (row.machine_category as string | null) ?? null,
      cell: (row.machine_cell as string | null) ?? null,
    },
    planTitle: asked.title,
    plannedOn: await plannedOnOfTicket(client, tenantId, ticketId),
    doneOn: stored.date,
    items: asked.items,
    report,
    requests: await requestsOfTicket(client, tenantId, ticketId),
    doneBy: ids.map((id) => names.get(id) ?? id),
    generatedAt: new Date(),
  };
}

/** `PM_<machine>_<date>.pdf`, the plant tool's own file name. */
function fileName(input: PmPdfInput): string {
  return `PM_${input.machine.code ?? (input.numbered ? input.ref : 'job')}_${input.doneOn ?? ''}.pdf`.replace(
    /[^A-Za-z0-9._-]+/g,
    '_',
  );
}

/**
 * GET /api/v1/tickets/:id/pm-pdf (ADR 0276 rule 6): a filed PM report as the plant's form CE-MTN-F-10, for anyone who
 * reads the PM dates. Until maintenance, production and the review have all signed, it carries a status line naming
 * what is missing.
 */
async function sendPmPdf(
  deps: PdfDeps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const auth = await requireAuth(deps.pool, request, reply);
  if (!auth) return;
  if (!canReadPmOccurrences({ ...actorOf(auth), cell: auth.cell })) {
    reply.code(403).send(apiError('forbidden', 'This PM report is not yours to print'));
    return;
  }
  const id = (request.params as { id: string }).id;
  const input = isUuid(id)
    ? await withTenant(deps.pool, auth.tenantId, (client) => pmPdfInput(client, auth.tenantId, id))
    : 'missing';
  if (input === 'missing') {
    reply.code(404).send(apiError('not_found', 'Unknown ticket'));
    return;
  }
  if (input === 'no-report') {
    reply.code(409).send(apiError('conflict', 'This job has no PM report yet'));
    return;
  }
  const bytes = await renderOrBusy(reply, () =>
    renderPdf(renderPmReportHtml(input), deps.chromiumPath),
  );
  if (bytes) sendBytes(reply, bytes, fileName(input));
}

export function registerPmPdf(app: FastifyInstance, deps: PdfDeps): void {
  app.get('/api/v1/tickets/:id/pm-pdf', (request, reply) => sendPmPdf(deps, request, reply));
}
