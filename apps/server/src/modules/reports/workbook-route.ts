import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { canAnalytics, workbookSheets, type ExportSheet } from '@uptimo/domain';
import { apiError, figuresDay } from '@uptimo/shared';
import { withTenant } from '@uptimo/db';
import {
  nameCodes,
  personNames,
  requireAuth,
  tenantInfo,
  tenantSlugFromHost,
} from '../identity/index.js';
import { actorOf, docHeadsOf, forbidden, plantToday, setting } from '../plant/index.js';
import { loadEngineData, readProfile } from '../analytics/index.js';
import { pmReportsForExport } from '../tickets/index.js';
import { exportDataFor } from './export-data.js';
import { sendBytes, type PdfDeps } from './pdf-send.js';
import { writeXlsx } from './xlsx.js';
import { contract } from '../../kernel/index.js';
import { asOfQuerySchema } from './report-pdf.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const DATE_PROBLEM = (): ReturnType<typeof apiError> =>
  apiError('validation', 'Use a date like 2026-11-14', 'asOf');

const PART_PROBLEM = (): ReturnType<typeof apiError> =>
  apiError('validation', 'Leave part out, or ask for part=machines', 'part');

type Part = 'all' | 'machines';
type Asked =
  { ok: true; asOf?: string; part: Part } | { ok: false; problem: ReturnType<typeof apiError> };

/** `asOf` is optional; when given it must be a real plant date. `part=machines` asks for the register sheets only. */
function askedDate(query: unknown): Asked {
  const { asOf, part } = (query ?? {}) as { asOf?: unknown; part?: unknown };
  if (part !== undefined && part !== 'machines') return { ok: false, problem: PART_PROBLEM() };
  const which: Part = part === 'machines' ? 'machines' : 'all';
  if (asOf === undefined) return { ok: true, part: which };
  if (typeof asOf === 'string' && figuresDay.safeParse(asOf).success)
    return { ok: true, asOf, part: which };
  return { ok: false, problem: DATE_PROBLEM() };
}

/** The five register sheets of the whole workbook, in its order (the old export's machine sheets). */
const REGISTER_SHEETS = new Set([
  'CNC Machine Master',
  'Conventional Machines',
  'Process Machines',
  'DG Sets',
  'Utilities',
]);
const MACHINES_TITLE = 'LIST OF MACHINERY & UTILITIES';

/**
 * The machines list as the old platform's export heads each sheet (Bhaven's review rows 24, 34): the company, the
 * document title, `DOC. NO.- <number>`, then the sheet's own title, its column row and its machines. The number and
 * title are the plant's own (setting `audit.forms`, register `machines`) when set; without a number there is no
 * number line.
 */
export function machineSheets(
  sheets: readonly ExportSheet[],
  head: { formNo?: string; title?: string } | undefined,
): ExportSheet[] {
  const docNo = head?.formNo?.trim();
  const docTitle = head?.title ?? MACHINES_TITLE;
  return sheets
    .filter((sheet) => REGISTER_SHEETS.has(sheet.name))
    .map((sheet) => {
      const [company, ...rest] = sheet.rows;
      // A company that has typed no number for the register prints no number line (migration 0162).
      const number = docNo ? [[`DOC. NO.- ${docNo}`]] : [];
      return { ...sheet, rows: [company ?? [], [docTitle], ...number, ...rest] };
    });
}

/** The tenant's slug for the file name: the host's first label, matching the sign-in check's own tenant. */
function slugFor(request: FastifyRequest, tenantName: string): string {
  const slug = tenantSlugFromHost(request.headers.host ?? '');
  return slug?.replace(/[^A-Za-z0-9-]+/g, '-') ?? tenantName.replace(/[^A-Za-z0-9]+/g, '-');
}

async function buildWorkbook(
  deps: PdfDeps,
  tenantId: string,
  asked: { asOf?: string; part: Part },
): Promise<{ asOf: string; bytes: Buffer }> {
  return withTenant(deps.pool, tenantId, async (tx) => {
    const asOf = asked.asOf ?? (await plantToday(tx, tenantId));
    const data = await loadEngineData(tx, tenantId, false); // text as recorded (ADR 0229)
    const profile = await readProfile(tx, tenantId);
    const tenant = await tenantInfo(tx, tenantId);
    // The PM sheets are the plant's own plans and closed jobs (50 R15), never the platform's frozen key.
    const pmReports = await pmReportsForExport(tx, tenantId);
    const exportData = exportDataFor({ data, profile, tenant: tenant.name, asOf, pmReports });
    if (asked.part === 'machines') {
      const head = docHeadsOf(await setting(tx, tenantId, 'audit.forms'))?.machines;
      return { asOf, bytes: writeXlsx(machineSheets(workbookSheets(exportData), head)) };
    }
    const sheets = nameCodes(workbookSheets(exportData), await personNames(tx, tenantId));
    return { asOf, bytes: writeXlsx(sheets) };
  });
}

/**
 * `GET /api/v1/reports/workbook.xlsx`: the whole data set as the platform's 17 sheets, made when asked for and
 * sent as a download. Nothing is stored. `asOf` is optional and defaults to the plant's today. `part=machines` sends
 * only the five register sheets, headed as the old export (the Machines register's "Download Excel").
 */
async function sendWorkbook(
  deps: PdfDeps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const ctx = await requireAuth(deps.pool, request, reply);
  if (!ctx) return;
  if (!canAnalytics(actorOf(ctx))) return forbidden(reply);
  const asked = askedDate(request.query);
  if (!asked.ok) {
    reply.code(422).send(asked.problem);
    return;
  }
  const tenant: { name: string } = await withTenant(deps.pool, ctx.tenantId, (tx) =>
    tenantInfo(tx, ctx.tenantId),
  );
  const built = await buildWorkbook(deps, ctx.tenantId, asked);
  const what = asked.part === 'machines' ? 'machines' : 'workbook';
  sendBytes(reply, built.bytes, `${slugFor(request, tenant.name)}-${what}-${built.asOf}.xlsx`, {
    type: XLSX_MIME,
    disposition: 'attachment',
  });
}

export function registerWorkbookRoute(app: FastifyInstance, deps: PdfDeps): void {
  app.get('/api/v1/reports/workbook.xlsx', contract({ query: asOfQuerySchema }), (request, reply) =>
    sendWorkbook(deps, request, reply),
  );
}
