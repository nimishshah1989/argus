import type { FastifyInstance } from 'fastify';
import { PM_MOVE_FREE_DAYS } from '@uptimo/shared';
import { canPlanPm } from '@uptimo/domain/pm-lifecycle';
import { addApprovalGate } from '../../kernel/index.js';
import { actorOf, machinesByIds } from '../plant/index.js';
import { occurrenceById } from './repo/occurrences.js';

const DAY_MS = 86_400_000;
const days = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** A move by more than the free days, either way. */
const farMove = (from: string, to: string | undefined): boolean =>
  to !== undefined && Math.abs(days(from, to)) > PM_MOVE_FREE_DAYS;

/**
 * "Skip a PM, or move it more than 7 days" (S87, ADR 0349): maintenance's move of a PM date by more than 7 days either
 * way, and the cancel of a PM date, wait for the maintenance head when that approval is on. Production's own answers
 * (confirm, propose a date) never wait: they are the built-in approval already.
 */
export function registerPmApprovalGates(app: FastifyInstance): void {
  for (const name of ['move', 'cancel'] as const)
    addApprovalGate(app, {
      kind: 'pmMove',
      method: 'POST',
      url: `/api/v1/pm/occurrences/:id/${name}`,
      check: async (tx, request, auth) => {
        if (!canPlanPm(actorOf(auth))) return null;
        const id = (request.params as { id: string }).id;
        if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
        const occ = await occurrenceById(tx, auth.tenantId, id);
        if (!occ || occ.state === 'done' || occ.state === 'cancelled') return null;
        const to = (request.body as { plannedOn?: string } | null)?.plannedOn;
        if (name === 'move' && !farMove(occ.plannedOn, to)) return null;
        const [machine] = await machinesByIds(tx, auth.tenantId, [occ.machineId]);
        const subject = `${machine?.code ?? 'PM'} · ${occ.plannedOn}`;
        return { subject, detail: name === 'move' ? `moved to ${to}` : 'skipped' };
      },
    });
}
