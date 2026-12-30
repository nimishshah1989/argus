import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import type { ApprovalKind } from '@uptimo/shared';
import type { AuthContext } from './context.js';

/** What a gated request would change, in the plant's words, when it needs a second person. */
export interface GatedChange {
  subject: string;
  detail: string;
}

/**
 * One write that may wait for a second person (ADR 0349). The module that owns the route says when a request is one
 * (a closed ticket, a move of more than 7 days): `check` answers null when it is not, and the change otherwise. It runs
 * in the caller's tenant transaction and writes nothing.
 */
export interface ApprovalGate {
  kind: ApprovalKind;
  method: string;
  /** The route as Fastify knows it, e.g. `/api/v1/tickets/:id/report`. */
  url: string;
  check: (
    tx: Pick<PoolClient, 'query'>,
    request: FastifyRequest,
    auth: AuthContext,
  ) => Promise<GatedChange | null>;
}

const gates = new WeakMap<FastifyInstance, ApprovalGate[]>();

/** Adds a gate; the approvals hook (plant) reads them on every write. */
export function addApprovalGate(app: FastifyInstance, gate: ApprovalGate): void {
  const list = gates.get(app) ?? [];
  list.push(gate);
  gates.set(app, list);
}

/** Every gate on one route, in the order they were added: one route can wait for more than one kind. */
export function approvalGatesOf(
  app: FastifyInstance,
  method: string,
  url: string | undefined,
): ApprovalGate[] {
  return (gates.get(app) ?? []).filter((gate) => gate.method === method && gate.url === url);
}

/** The header an approval's own replay carries: a one-time key made in this process for it. */
export const REPLAY_HEADER = 'x-uptimo-approval-replay';

interface Replay {
  auth: AuthContext;
  approvalId: string;
}

const replays = new Map<string, Replay>();

/**
 * Hands a request made inside this process (`app.inject`) the maker's sign-in, so an approved change is made as the
 * person who asked for it, with their rights as they are now. The key is random, lives only in memory and works once.
 */
export function replayKey(auth: AuthContext, approvalId: string): string {
  const key = randomBytes(32).toString('base64url');
  replays.set(key, { auth, approvalId });
  setTimeout(() => replays.delete(key), 60_000).unref();
  return key;
}

/** The replay a header names, once; undefined for anything else. */
export function takeReplay(header: string | string[] | undefined): Replay | undefined {
  if (typeof header !== 'string') return undefined;
  const found = replays.get(header);
  if (found) replays.delete(header);
  return found;
}

const approved = new WeakMap<FastifyRequest, string>();

/** Marks a request as an approved change being made, so its gate lets it through. */
export function markApprovedReplay(request: FastifyRequest, approvalId: string): void {
  approved.set(request, approvalId);
}

export function approvedReplayOf(request: FastifyRequest): string | undefined {
  return approved.get(request);
}
