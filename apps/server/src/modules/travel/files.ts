import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { apiError, travelMonthQuerySchema, travelRupees, type TravelTeam } from '@uptimo/shared';
import { workbookBytes, type Sheet } from '@uptimo/shared/xlsx';
import { canLogTravel, canSeeTeamTravel, canSetTravelRates, type Role } from '@uptimo/domain';
import { totalsOf } from '@uptimo/domain/travel';
import {
  contract,
  idOrNotFound,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../kernel/index.js';
import { peopleByIds, tenantInfo } from '../identity/index.js';
import { plantToday } from '../plant/index.js';
import { renderOrBusy, renderPdf, sendBytes } from '../reports/index.js';
import { conveyanceReportHtml } from './pdf-template.js';
import { rowState } from './requests.js';
import { claimById, claimOf, claimsOfMonth, tripsOf, tripsOfMonth } from './repo.js';
import { claimView, kmOf, personName, ratesOf, travelSteps } from './service.js';

const P = '/api/v1/travel';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Caller = (
  pool: AppConfig['pool'],
  request: FastifyRequest,
  reply: FastifyReply,
  check: (ctx: { role: Role; grants: readonly string[] }) => boolean,
) => Promise<AuthContext | null>;

interface Helpers {
  caller: Caller;
  monthOr: (tx: PoolClient, tenantId: string, month: string | undefined) => Promise<string>;
}

const STATUS_WORDS: Record<string, string> = {
  draft: 'Not sent',
  waiting: 'Waiting',
  approved: 'Approved',
  refused: 'Sent back',
};

/** The team's month (ADR 0420 point 5): one row per person who logged a trip or sent the month, names sorted. */
async function teamOf(tx: PoolClient, ctx: AuthContext, month: string): Promise<TravelTeam> {
  const claims = await claimsOfMonth(tx, month);
  const steps = await travelSteps(tx, ctx.tenantId);
  const names = new Map(
    (
      await peopleByIds(
        tx,
        ctx.tenantId,
        claims.map((c) => c.person_id),
      )
    ).map((p) => [p.id, p.name]),
  );
  const rows = claims
    .map((c) => ({
      personId: c.person_id,
      name: names.get(c.person_id) ?? '—',
      claimId: c.id,
      status: c.status,
      sentAt: c.sent_at ? c.sent_at.toISOString() : null,
      trips: c.trips,
      km: kmOf(c.km),
      ...rowState(ctx, steps, c),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const totals = totalsOf(rows.map((r) => ({ times: 0, km: r.km, amountPaise: r.amountPaise })));
  return {
    month,
    rows,
    totals: {
      ...totals,
      trips: rows.reduce((sum, r) => sum + r.trips, 0),
      times: claims.reduce((sum, c) => sum + c.times, 0),
    },
    rates: await ratesOf(tx, ctx.tenantId),
    canSetRates: canSetTravelRates({ role: ctx.role as Role, grants: ctx.grants }),
  };
}

async function teamSheets(tx: PoolClient, ctx: AuthContext, month: string): Promise<Sheet[]> {
  const team = await teamOf(tx, ctx, month);
  const names = new Map(team.rows.map((r) => [r.personId, r.name]));
  const trips = await tripsOfMonth(tx, month);
  return [
    {
      name: 'By person',
      rows: [
        ['Person', 'Trips', 'Km', 'Amount (Rs)', 'Status', 'Waiting for'],
        ...team.rows.map((r) => [
          r.name,
          r.trips,
          r.km,
          Number(travelRupees(r.amountPaise)),
          STATUS_WORDS[r.status] ?? r.status,
          r.waitingFor ?? '',
        ]),
        [
          'Total',
          team.totals.trips,
          team.totals.km,
          Number(travelRupees(team.totals.amountPaise)),
          '',
          '',
        ],
      ],
    },
    {
      name: 'Every trip',
      rows: [
        [
          'Person',
          'Date',
          'From',
          'To',
          'Mode (times)',
          'Vehicle',
          'Km',
          'Rs per km',
          'Amount (Rs)',
          'Note',
        ],
        ...trips.map((t) => [
          names.get(t.person_id) ?? '—',
          t.trip_date,
          t.from_place,
          t.to_place,
          t.times,
          t.vehicle === 'two_wheeler' ? '2-wheeler' : '4-wheeler',
          kmOf(t.km),
          Number(travelRupees(t.rate_paise)),
          Number(travelRupees(Number(t.amount_paise))),
          t.note ?? '',
        ]),
      ],
    },
  ];
}

export function registerTravelFiles(app: FastifyInstance, config: AppConfig, h: Helpers): void {
  const { pool } = config;

  app.get(`${P}/team`, contract({ query: travelMonthQuerySchema }), async (request, reply) => {
    const ctx = await h.caller(pool, request, reply, canSeeTeamTravel);
    if (!ctx) return;
    const query = travelMonthQuerySchema.safeParse(request.query);
    if (!query.success)
      return reply.code(422).send(apiError('validation', 'Use a month like 2026-12', 'month'));
    const body = await withTenant(pool, ctx.tenantId, async (tx) =>
      teamOf(tx, ctx, await h.monthOr(tx, ctx.tenantId, query.data.month)),
    );
    return reply.send(body);
  });

  app.get(`${P}/team/xlsx`, contract({ query: travelMonthQuerySchema }), async (request, reply) => {
    const ctx = await h.caller(pool, request, reply, canSeeTeamTravel);
    if (!ctx) return;
    const query = travelMonthQuerySchema.safeParse(request.query);
    if (!query.success)
      return reply.code(422).send(apiError('validation', 'Use a month like 2026-12', 'month'));
    const { month, sheets } = await withTenant(pool, ctx.tenantId, async (tx) => {
      const m = await h.monthOr(tx, ctx.tenantId, query.data.month);
      return { month: m, sheets: await teamSheets(tx, ctx, m) };
    });
    sendBytes(
      reply.header('cache-control', 'no-store'),
      Buffer.from(workbookBytes(sheets)),
      `travel-claims-${month}.xlsx`,
      {
        type: XLSX_MIME,
        disposition: 'attachment',
      },
    );
  });

  registerClaimPdf(app, config, h);
}

/** `GET /travel/claims/:id/pdf`: the paper form, filled from the app. */
function registerClaimPdf(app: FastifyInstance, config: AppConfig, h: Helpers): void {
  const { pool } = config;
  app.get(`${P}/claims/:id/pdf`, async (request, reply) => {
    const ctx = await h.caller(pool, request, reply, (c) => canLogTravel(c) || canSeeTeamTravel(c));
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'claim')) return;
    const input = await withTenant(pool, ctx.tenantId, async (tx) => {
      const row = await claimById(tx, id);
      const team = canSeeTeamTravel({ role: ctx.role as Role, grants: ctx.grants });
      if (!row || (!team && row.person_id !== ctx.personId)) return null;
      const claim = await claimOf(tx, row.person_id, row.month);
      const info = await tenantInfo(tx, ctx.tenantId);
      return {
        company: info.name,
        timeZone: info.time_zone,
        printedOn: await plantToday(tx, ctx.tenantId),
        claim: await claimView(tx, ctx, {
          claim,
          person: { id: row.person_id, name: await personName(tx, ctx.tenantId, row.person_id) },
          month: row.month,
          trips: claim ? await tripsOf(tx, claim.id) : [],
          steps: await travelSteps(tx, ctx.tenantId),
        }),
      };
    });
    if (!input) return reply.code(404).send(apiError('not_found', 'Unknown claim', 'id'));
    const bytes = await renderOrBusy(reply, () =>
      renderPdf(conveyanceReportHtml(input), config.chromiumPath),
    );
    if (!bytes) return;
    const who =
      input.claim.person.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'person';
    sendBytes(reply, bytes, `conveyance-${who}-${input.claim.month}.pdf`);
  });
}
