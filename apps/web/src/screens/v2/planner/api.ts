import type {
  PlannerBoardReply,
  PlannerChange,
  PlannerChangesReply,
  PlannerPerson,
  PlannerPersonUpdate,
  PlannerPlan,
  PlannerPosition,
  RosterRules,
  RosterShifts,
  SnapshotPlacement,
} from '@uptimo/shared';
import { http } from '../../../data/index.js';

const P = '/api/v1/planner';
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined
    ? {}
    : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
});

export const BOARD_KEY = ['planner', 'board'] as const;
export const PLANS_KEY = ['planner', 'plans'] as const;

export const getBoard = (): Promise<PlannerBoardReply> => http(`${P}/board`);

export type ChangeReason = 'edit' | 'smart_plan' | 'rotation' | 'undo';

/** One change of the board; the reply says applied (with its undo) or refused (with every reason). */
export const postChanges = (body: {
  changes: PlannerChange[];
  expect?: string;
  reason: ChangeReason;
}): Promise<PlannerChangesReply> => http(`${P}/changes`, json('POST', body));

export const createPosition = (body: Partial<PlannerPosition>): Promise<PlannerPosition> =>
  http(`${P}/positions`, json('POST', body));

export const updatePosition = (
  id: string,
  body: Partial<PlannerPosition>,
): Promise<PlannerPosition> => http(`${P}/positions/${id}`, json('PATCH', body));

export const updatePerson = (id: string, body: PlannerPersonUpdate): Promise<PlannerPerson> =>
  http(`${P}/people/${id}`, json('PATCH', body));

export const saveSettings = (body: {
  shifts?: RosterShifts;
  rules?: RosterRules;
}): Promise<{ ok: true }> => http(`${P}/settings`, json('PUT', body));

export const getPlans = (): Promise<PlannerPlan[]> => http(`${P}/plans`);

export const getPlan = (id: string): Promise<PlannerPlan & { placements: SnapshotPlacement[] }> =>
  http(`${P}/plans/${id}`);

export const savePlan = (body: {
  name: string;
  approve?: boolean;
  validFrom?: string | null;
  validTo?: string | null;
}): Promise<PlannerPlan> => http(`${P}/plans`, json('POST', body));

export const deletePlan = (id: string): Promise<{ ok: true }> =>
  http(`${P}/plans/${id}`, json('DELETE'));

export const loadPlan = (id: string): Promise<PlannerChangesReply> =>
  http(`${P}/plans/${id}/load`, json('POST'));

export const planStep = (id: string, step: 'approve' | 'lock' | 'unlock'): Promise<PlannerPlan> =>
  http(`${P}/plans/${id}/${step}`, json('POST'));
